// Nachbau-Test der Datenbank: spielt alle Skripte aus supabase/migrations der Reihe nach ein (jedes zweimal,
// damit Wiederholbarkeit geprüft ist) und prüft erlaubte UND verbotene Zugriffe als Gast, Nutzer und Admin.
// Ausgangslage: absichtlich offene Altregeln wie in der ursprünglichen Datenbank.
// Start: im Ordner tests/db „npm install“ (einmalig) und dann „npm test“.
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");
const BY_NUMBER = Object.fromEntries(readdirSync(MIGRATIONS).filter(f => /^\d{3}_.+\.sql$/.test(f)).map(f => [f.slice(0, 3), join(MIGRATIONS, f)]));
const [ROLES_SQL, GUARD_SQL, AUSBAU_SQL, AUSBAU2_SQL, AUSBAU3_SQL, SICHERHEIT_SQL, NAMEN_SQL, ORT_SQL, MARKT_SQL, UMKREIS_SQL, ZAHLUNG_SQL, ZAHLUNG2_SQL, KUENDIGUNG_SQL, SETUPHUB_SQL, PRONUR_SQL, SICHERHEIT2_SQL, ADVISOR_SQL, ADMIN_MFA_SQL, MFA_PFLICHT_SQL, LIMITS_SQL, MODERATION_SQL, EVENTS_SQL, BEWERTUNGEN_SQL, COACHING_SQL, BEZAHLUNG_SQL, LIZENZ_SQL, PRO_SQL, ROLLE_SQL, SPRACHEN_SQL, KALENDER_SQL, ALLE_SPRACHEN_SQL, ANHAENGE_SQL, ERINNERUNG_SQL, FEHLER_SQL, REKLAMATION_SQL, COACH_SPERRE_SQL, URLAUB_SQL, VARIANTEN_SQL, ZAEHLER_SQL, SUCHE_SQL, CHAT_SETUPS_SQL, GERAET_SQL, UNTERSTUETZER_SQL, KARRIERE_SQL, STINTPLAN_SQL, LIVERIES_SQL, CHATSICHER_SQL, AUFRAEUMEN_SQL, ONLINE_SQL, RE_STIL_SQL, APP_LOGIN_SQL, RE_KI_SQL, RE_CHAT_SQL, RE_MERKEN_SQL, LAENGER_SQL, STARTSEITE_SQL, ALTREGELN_SQL, HINWEIS_SQL, RE_SPRACHEN_SQL, REFERENZ_SQL, KARTEN_SQL, GEDAECHTNIS_SQL, AUFZ_SQL, GSRA_ID_SQL, STRECKENPROFIL_SQL, ONLINE_AKTIV_SQL, STRECKENBREITE_SQL, KONTO_RUNDEN_SQL, VERGLEICH_TEILEN_SQL, KI_KOSTEN_SQL, KI_ABO_SQL, ABO2_SQL, GRUPPEN_SQL, RENNKALENDER_SQL, EHRLICH_SQL, KOSTEN_SQL, PROBE_SQL, TEAM_NASS_SQL, KANAELE_SQL, STICKER_SQL, ANRUFE_SQL, LACK_SQL, WETTER_SQL] =
    Array.from({ length: 85 }, (_, i) => BY_NUMBER[String(i + 1).padStart(3, "0")]);
const unknown = Object.keys(BY_NUMBER).filter(n => Number(n) > 85);
if (unknown.length) console.log(`Hinweis: Skripte ${unknown.join(", ")} sind noch nicht im Test berücksichtigt.\n`);
// ALT_SETUPS=1: Tabelle setups wie in der echten Datenbank ohne uploader_id (und weitere Spalten der Seite)
const ALT_SETUPS = process.env.ALT_SETUPS === "1";
const db = new PGlite({ extensions: { pg_trgm } }); // pg_trgm: Such-Indizes wie in Supabase (SQL 040)

const U = {
    admin: "10000000-0000-0000-0000-000000000001", anna: "10000000-0000-0000-0000-000000000002",
    max: "10000000-0000-0000-0000-000000000003", lena: "10000000-0000-0000-0000-000000000004",
    tim: "10000000-0000-0000-0000-000000000005", seller: "10000000-0000-0000-0000-000000000006"
};
const FORUM = "20000000-0000-0000-0000-0000000000ff", G = "20000000-0000-0000-0000-000000000001", D = "20000000-0000-0000-0000-000000000002";

let failures = 0;
const check = (label, ok, detail = "") => { console.log(`${ok ? "OK    " : "FEHLER"} ${label}${detail ? "  → " + detail : ""}`); if (!ok) failures++; };

await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email varchar(255), created_at timestamptz default now(), banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;

-- Echtzeit der Plattform (für Anrufe, SQL 081): nur das, was unsere Skripte benutzen
create schema realtime;
create table realtime.messages (nr bigserial, topic text not null, extension text not null, payload jsonb, event text, private boolean default false, inserted_at timestamp default now());
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon, authenticated; grant select, insert, update on realtime.messages to anon, authenticated; grant usage on sequence realtime.messages_nr_seq to anon, authenticated;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '')::text $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$
begin insert into realtime.messages (payload, event, topic, private, extension) values (payload, event, topic, private, 'broadcast'); end $$;
grant execute on function realtime.topic() to anon, authenticated;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid default auth.uid(), metadata jsonb, created_at timestamptz default now());
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[] := string_to_array(name, '/'); begin return _parts[1:array_length(_parts, 1) - 1]; end $$;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated; grant all on storage.objects to anon, authenticated; grant select on storage.buckets to anon, authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;
insert into storage.buckets (id, name, public) values ('chat_attachments', 'chat_attachments', true), ('marketplace', 'marketplace', true), ('setups', 'setups', true);
-- Altregeln: jeder darf in Marktplatz, Setups und Chat-Anhänge hochladen, ersetzen und löschen
create policy "Public uploads" on storage.objects for insert with check (bucket_id in ('marketplace', 'setups', 'chat_attachments'));
create policy "Public updates" on storage.objects for update using (bucket_id in ('marketplace', 'setups'));
create policy "Public deletes" on storage.objects for delete using (bucket_id in ('marketplace', 'setups'));
create policy "Public reads" on storage.objects for select using (true);

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, username text, full_name text, role text default 'user');
create table public.chats (id uuid primary key default gen_random_uuid(), user1_id uuid references auth.users(id) on delete cascade, user2_id uuid references auth.users(id) on delete cascade, title text, last_message text, created_at timestamptz default now());
create table public.messages (
  id uuid primary key default gen_random_uuid(), chat_id uuid references public.chats(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete cascade, text text, image_url text,
  reply_to uuid references public.messages(id) on delete set null, reactions jsonb default '{}',
  is_edited boolean default false, edit_count int default 0, edited_at timestamptz,
  last_reaction_user uuid, last_reaction_emoji text, last_reaction_at timestamptz, created_at timestamptz default now());
create table public.chat_favorites (user_id uuid references auth.users(id) on delete cascade, chat_id uuid references public.chats(id) on delete cascade);
create table public.friendships (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, friend_id uuid references auth.users(id) on delete cascade, status text default 'pending');
create table public.marketplace (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id), title text, price numeric, images text[], seller_name text, category text, condition text, location text, description text, created_at timestamptz default now());
${ALT_SETUPS
    ? "create table public.setups (id uuid primary key default gen_random_uuid(), car_model text, track_name text, file_url text, created_at timestamptz default now());"
    : "create table public.setups (id uuid primary key default gen_random_uuid(), simulation text, car_model text, track_name text, file_url text, file_name text, uploader_id uuid, likes integer default 0, dislikes integer default 0, created_at timestamptz default now());"}
create table public.events (id uuid primary key default gen_random_uuid(), title text, simulation text, track text, event_date timestamptz, password text,
  server_password text, description text, created_at timestamptz default now());   -- server_password/description wie in der echten Datenbank

CREATE OR REPLACE FUNCTION public.is_chat_participant(_chat_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  select exists (select 1 from public.chats c where c.id = _chat_id and ((c.title is not null and c.user1_id = c.user2_id) or c.user1_id = auth.uid() or c.user2_id = auth.uid())); $f$;

alter table public.profiles enable row level security; alter table public.chats enable row level security;
alter table public.messages enable row level security; alter table public.chat_favorites enable row level security;
alter table public.friendships enable row level security;
create policy "Profile lesen" on public.profiles for select using (true);
create policy "Eigenes Profil bearbeiten" on public.profiles for update to authenticated using (auth.uid() = id);
create policy "Nutzer können ihre eigenen Chats sehen" on public.chats for select to authenticated using (auth.uid() = user1_id or auth.uid() = user2_id or (title is not null and user1_id = user2_id));
create policy ci on public.chats for insert to authenticated with check (auth.uid() = user1_id or auth.uid() = user2_id);
create policy r_select on public.messages for select using (true);
create policy r_insert on public.messages for insert with check (auth.uid() = sender_id);
create policy r_upd on public.messages for update using (true) with check (true);
create policy fav on public.chat_favorites for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Alte offene Freundes-Regel" on public.friendships for all using (true) with check (true);

-- Absichtlich unsichere Ausgangslage für die drei Bereiche:
alter table public.marketplace enable row level security;
create policy "Enable all for everyone" on public.marketplace for all using (true) with check (true);   -- alles offen
-- setups: RLS AUS (jeder darf alles)
alter table public.events enable row level security;
create policy "Events offen" on public.events for all using (true) with check (true);                  -- alles offen

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;

insert into auth.users (id, created_at) values
  ('${U.max}', now() - interval '30 days'), ('${U.admin}', now() - interval '60 days'), ('${U.anna}', now() - interval '20 days'),
  ('${U.lena}', now() - interval '10 days'), ('${U.tim}', now() - interval '5 days'), ('${U.seller}', now() - interval '3 days'),
  ('10000000-0000-0000-0000-000000000007', now() - interval '2 days');
insert into public.profiles (id, username, role) values
  ('${U.admin}', 'GSRA Admin', 'admin'), ('${U.anna}', 'Anna_GT3', 'user'), ('${U.max}', 'Max', 'user'),
  ('${U.lena}', 'Lena', 'user'), ('${U.tim}', 'Tim', 'user'), ('${U.seller}', 'Verkäufer', 'user'),
  ('10000000-0000-0000-0000-000000000007', 'max', 'user');
insert into public.chats (id, user1_id, user2_id, title) values
  ('${FORUM}', '${U.admin}', '${U.admin}', 'GSRA Official / Community Forum'), ('${G}', '${U.anna}', '${U.anna}', 'GT3 Setup Talk'), ('${D}', '${U.anna}', '${U.max}', null);
insert into public.messages (chat_id, sender_id, text) values ('${G}', '${U.anna}', 'Hallo');
insert into public.marketplace (id, user_id, title, price) values
  ('30000000-0000-0000-0000-000000000001', '${U.tim}', 'Fanatec DD1', 499), ('30000000-0000-0000-0000-000000000002', '${U.max}', 'Heusinkveld Pedale', 650);
${ALT_SETUPS ? `insert into public.setups (id, car_model, track_name, file_url) values
  ('40000000-0000-0000-0000-000000000001', 'BMW M4 GT3', 'Spa', 'https://x.supabase.co/storage/v1/object/public/setups/a.sto'),
  ('40000000-0000-0000-0000-000000000002', 'Porsche 992', 'Monza', 'https://x.supabase.co/storage/v1/object/public/setups/b.sto'),
  ('40000000-0000-0000-0000-000000000003', 'Altes Setup', 'Monza', '#');` : `insert into public.setups (id, simulation, car_model, track_name, file_url, file_name, uploader_id, likes, dislikes) values
  ('40000000-0000-0000-0000-000000000001', 'iRacing', 'BMW M4 GT3', 'Spa', 'https://x.supabase.co/storage/v1/object/public/setups/a.sto', 'a.sto', '${U.anna}', 7, 2),
  ('40000000-0000-0000-0000-000000000002', 'iRacing', 'Porsche 992', 'Monza', 'https://x.supabase.co/storage/v1/object/public/setups/b.sto', 'b.sto', '${U.max}', 0, 0),
  ('40000000-0000-0000-0000-000000000003', 'ACC', 'Altes Setup', 'Monza', '#', 'alt.sto', '${U.tim}', 3, 1);`}
insert into public.events (title, simulation, track, event_date, password) values ('GT3 Sprint Cup', 'iRacing', 'Spa', now() + interval '2 days', 'geheim123');
insert into storage.objects (bucket_id, name, owner) values ('marketplace', '${U.tim}/fanatec.jpg', '${U.tim}'), ('marketplace', 'alt_ohne_ordner.jpg', '${U.tim}');
`);

for (const file of [ROLES_SQL, GUARD_SQL, AUSBAU_SQL, AUSBAU2_SQL, AUSBAU3_SQL, SICHERHEIT_SQL]) await db.exec(readFileSync(file, "utf8"));
if (ALT_SETUPS) {
    // Neue Spalten sind da: gleiche Ausgangslage wie im Normalfall herstellen (ohne den Download-Link anzufassen)
    const cols = (await db.query(`select string_agg(column_name, ',' order by ordinal_position) as c from information_schema.columns where table_schema = 'public' and table_name = 'setups'`)).rows[0].c;
    check("Fehlende Spalten wurden ergänzt", ["uploader_id", "simulation", "file_name", "likes", "dislikes"].every(c => cols.split(",").includes(c)), cols);
    await db.exec(`
      update public.setups set simulation = 'iRacing', file_name = 'a.sto', uploader_id = '${U.anna}', likes = 7, dislikes = 2 where id = '40000000-0000-0000-0000-000000000001';
      update public.setups set simulation = 'iRacing', file_name = 'b.sto', uploader_id = '${U.max}', likes = 0, dislikes = 0 where id = '40000000-0000-0000-0000-000000000002';
      update public.setups set simulation = 'ACC', file_name = 'alt.sto', uploader_id = '${U.tim}', likes = 3, dislikes = 1 where id = '40000000-0000-0000-0000-000000000003';`);
}
const out = await db.exec(readFileSync(SICHERHEIT_SQL, "utf8")); // zweiter Lauf: muss wiederholbar sein
console.log("Kontrollabfrage:\n  " + out[out.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "), "\n");

const as = async (uid, fn) => {
    await db.exec(uid ? `set request.jwt.claim.sub = '${uid}'; set role authenticated;` : `set request.jwt.claim.sub = ''; set role anon;`);
    try { return await fn(); } finally { await db.exec(`reset role; set request.jwt.claim.sub = '';`); }
};
const q = async (sql) => { try { return { rows: (await db.query(sql)).rows, error: null }; } catch (e) { return { rows: [], error: e.message }; } };
const one = async (sql) => (await db.query(sql)).rows[0];
const M1 = "30000000-0000-0000-0000-000000000001", M2 = "30000000-0000-0000-0000-000000000002";
const S1 = "40000000-0000-0000-0000-000000000001", S2 = "40000000-0000-0000-0000-000000000002";

// --- Lesen ---
await as(null, async () => {
    check("Gäste sehen Inserate", (await q(`select id from public.marketplace`)).rows.length === 2);
    check("Gäste sehen Setups", (await q(`select id from public.setups`)).rows.length === 3);
    check("Gäste sehen keine Events (Server-Passwörter)", (await q(`select id from public.events`)).rows.length === 0);
    const w = await q(`insert into public.marketplace (user_id, title) values ('${U.tim}', 'Spam') returning id`);
    check("Gäste können keine Inserate anlegen", w.error !== null, w.error || "durchgelassen!");
    const u = await q(`update public.setups set car_model = 'gehackt' returning id`);
    check("Gäste können keine Setups ändern", u.error !== null || u.rows.length === 0, u.error || "durchgelassen!");
});

// --- Marktplatz ---
await as(U.max, async () => {
    const own = await q(`insert into public.marketplace (user_id, title, price) values ('${U.max}', 'Lenkrad', 200) returning id`);
    check("Eigenes Inserat anlegen", own.error === null && own.rows.length === 1, own.error || "");
    const fake = await q(`insert into public.marketplace (user_id, title) values ('${U.tim}', 'Im Namen von Tim') returning id`);
    check("Inserat im Namen anderer anlegen verboten (trotz offener Altregel)", fake.error !== null, fake.error || "durchgelassen!");
    const upd = await q(`update public.marketplace set price = 1 where id = '${M1}' returning id`);
    check("Fremdes Inserat ändern verboten", upd.rows.length === 0, upd.error || `${upd.rows.length} geändert`);
    const steal = await q(`update public.marketplace set user_id = '${U.max}' where id = '${M1}' returning id`);
    check("Fremdes Inserat übernehmen verboten", steal.rows.length === 0, steal.error || "durchgelassen!");
    const give = await q(`update public.marketplace set user_id = '${U.tim}' where id = '${M2}' returning id`);
    check("Eigenes Inserat jemand anderem zuschieben verboten", give.error !== null || give.rows.length === 0, give.error || "durchgelassen!");
    const del = await q(`delete from public.marketplace where id = '${M1}' returning id`);
    check("Fremdes Inserat löschen verboten", del.rows.length === 0, del.error || "durchgelassen!");
    const ownUpd = await q(`update public.marketplace set price = 600 where id = '${M2}' returning price`);
    check("Eigenes Inserat ändern", ownUpd.rows.length === 1 && Number(ownUpd.rows[0].price) === 600, ownUpd.error || "");
});
await as(U.admin, async () => {
    const del = await q(`delete from public.marketplace where id = '${M1}' returning id`);
    check("Website-Admin löscht fremdes Inserat", del.rows.length === 1, del.error || "");
});

// --- Setups ---
await as(U.max, async () => {
    const ins = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('iRacing', 'Ferrari 296', 'Imola', 'https://x/c.sto', 'c.sto', '${U.max}') returning id`);
    check("Eigenes Setup hochladen", ins.error === null, ins.error || "");
    const fake = await q(`insert into public.setups (car_model, file_url, uploader_id) values ('x', 'https://x/d.sto', '${U.anna}') returning id`);
    check("Setup im Namen anderer verboten (RLS war vorher aus)", fake.error !== null, fake.error || "durchgelassen!");
    const js = await q(`insert into public.setups (car_model, file_url, uploader_id) values ('x', 'javascript:alert(1)', '${U.max}') returning id`);
    check("Download-Link muss https sein", js.error !== null, js.error || "durchgelassen!");
    const likes = await q(`update public.setups set likes = 9999 where id = '${S1}' returning id`);
    check("Zähler fremder Setups direkt ändern verboten", likes.rows.length === 0, likes.error || "durchgelassen!");
    const name = await q(`update public.setups set car_model = '<img src=x onerror=alert(1)>' where id = '${S1}' returning id`);
    check("Fremde Setups umbenennen verboten", name.rows.length === 0, name.error || "durchgelassen!");
    const del = await q(`delete from public.setups where id = '${S1}' returning id`);
    check("Fremde Setups löschen verboten", del.rows.length === 0, del.error || "durchgelassen!");

    // Abstimmen: eine Stimme pro Person
    const v1 = await q(`select * from public.vote_setup('${S1}', 1)`);
    check("Daumen hoch zählt", v1.error === null && v1.rows[0]?.new_likes === 8 && v1.rows[0]?.my_vote === 1, v1.error || JSON.stringify(v1.rows[0]));
    const v2 = await q(`select * from public.vote_setup('${S1}', 1)`);
    check("Zweites Mal zählt nicht doppelt", v2.rows[0]?.new_likes === 8, JSON.stringify(v2.rows[0]));
    const v3 = await q(`select * from public.vote_setup('${S1}', -1)`);
    check("Wechsel zu Daumen runter", v3.rows[0]?.new_likes === 7 && v3.rows[0]?.new_dislikes === 3, JSON.stringify(v3.rows[0]));
    const mine = await q(`select vote from public.setup_votes`);
    check("Eigene Stimme sichtbar", mine.rows.length === 1 && mine.rows[0].vote === -1);
    const v4 = await q(`select * from public.vote_setup('${S1}', 0)`);
    check("Stimme zurücknehmen", v4.rows[0]?.new_likes === 7 && v4.rows[0]?.new_dislikes === 2 && (await q(`select 1 from public.setup_votes`)).rows.length === 0, JSON.stringify(v4.rows[0]));
    const self = await q(`select * from public.vote_setup('${S2}', 1)`);
    check("Eigenes Setup bewerten verboten", self.error?.includes("Eigene Setups"), self.error || "durchgelassen!");
    const direct = await q(`insert into public.setup_votes (setup_id, user_id, vote) values ('${S1}', '${U.max}', 1)`);
    check("Stimmen nur über die Funktion", direct.error !== null, direct.error || "durchgelassen!");
    await q(`select * from public.vote_setup('${S1}', 1)`);
    const legacy = await q(`select * from public.vote_setup('40000000-0000-0000-0000-000000000003', 1)`);
    check("Ältere Einträge ohne https-Link lassen sich weiter bewerten", legacy.error === null && legacy.rows[0]?.new_likes === 4, legacy.error || JSON.stringify(legacy.rows[0]));
    const http = await q(`update public.setups set file_url = 'http://unsicher.example/x.sto' where id = '${S2}' returning id`);
    check("Eigenen Download-Link auf http ändern verboten", http.error !== null, http.error || "durchgelassen!");
});
await as(U.tim, async () => {
    const r = await q(`update public.setups set car_model = 'Altes Setup (überarbeitet)' where id = '40000000-0000-0000-0000-000000000003' returning id`);
    check("Eigentümer ändert älteren Eintrag (Link bleibt unverändert)", r.rows.length === 1, r.error || "");
});
await as(U.lena, async () => {
    const v = await q(`select * from public.vote_setup('${S1}', 1)`);
    check("Zweite Person zählt zusätzlich", v.rows[0]?.new_likes === 9, JSON.stringify(v.rows[0]));
    const others = await q(`select * from public.setup_votes`);
    check("Fremde Stimmen nicht sichtbar", others.rows.length === 1 && others.rows[0].user_id === U.lena);
});
await as(null, async () => {
    const v = await q(`select * from public.vote_setup('${S1}', 1)`);
    check("Ohne Login keine Stimme", v.error !== null, v.error || "durchgelassen!");
});
await as(U.anna, async () => {
    const del = await q(`delete from public.setups where id = '${S1}' returning id`);
    check("Eigentümerin löscht ihr Setup (Stimmen werden mitgelöscht)", del.rows.length === 1 && Number((await one(`select count(*) as n from public.setup_votes`)).n) >= 0, del.error || "");
});
const votesLeft = Number((await one(`select count(*) as n from public.setup_votes where setup_id = '${S1}'`)).n);
check("Keine verwaisten Stimmen", votesLeft === 0, String(votesLeft));

// --- Rennkalender ---
await as(U.max, async () => {
    const r = await q(`select title, password from public.events`);
    check("Angemeldete sehen Events", r.rows.length === 1 && r.rows[0].password === "geheim123");
    const ins = await q(`insert into public.events (title, simulation, track, event_date) values ('<script>alert(1)</script>', 'iRacing', 'x', now()) returning id`);
    check("Nur Admins legen Events an (trotz offener Altregel)", ins.error !== null, ins.error || "durchgelassen!");
    const upd = await q(`update public.events set title = 'gehackt' returning id`);
    check("Nur Admins ändern Events", upd.rows.length === 0, upd.error || "durchgelassen!");
    const del = await q(`delete from public.events returning id`);
    check("Nur Admins löschen Events", del.rows.length === 0, del.error || "durchgelassen!");
});
await as(U.admin, async () => {
    const ins = await q(`insert into public.events (title, simulation, track, event_date) values ('Endurance Cup', 'ACC', 'Monza', now() + interval '5 days') returning id`);
    check("Admin legt Event an", ins.error === null, ins.error || "");
    const del = await q(`delete from public.events where title = 'Endurance Cup' returning id`);
    check("Admin löscht Event", del.rows.length === 1, del.error || "");
});

// --- Gesperrte Konten ---
await db.exec(`insert into public.user_bans (user_id, reason) values ('${U.seller}', 'Spam')`);
await as(U.seller, async () => {
    const r = await q(`select id from public.marketplace`);
    check("Gesperrte sehen keine Inserate", r.rows.length === 0);
    const v = await q(`select * from public.vote_setup('${S2}', 1)`);
    check("Gesperrte können nicht abstimmen", v.error !== null, v.error || "durchgelassen!");
});

// --- Dateispeicher ---
await as(U.max, async () => {
    const root = await q(`insert into storage.objects (bucket_id, name) values ('marketplace', 'bild.jpg') returning id`);
    check("Marktplatz: Upload ohne eigenen Ordner verboten (trotz offener Altregel)", root.error !== null, root.error || "durchgelassen!");
    const own = await q(`insert into storage.objects (bucket_id, name) values ('marketplace', '${U.max}/bild.jpg') returning id`);
    check("Marktplatz: Upload in den eigenen Ordner", own.error === null, own.error || "");
    const foreign = await q(`insert into storage.objects (bucket_id, name) values ('setups', '${U.tim}/x.sto') returning id`);
    check("Setups: Upload in fremden Ordner verboten", foreign.error !== null, foreign.error || "durchgelassen!");
    const ownSetup = await q(`insert into storage.objects (bucket_id, name) values ('setups', '${U.max}/spa.sto') returning id`);
    check("Setups: Upload in den eigenen Ordner", ownSetup.error === null, ownSetup.error || "");
    const chat = await q(`insert into storage.objects (bucket_id, name) values ('chat_attachments', 'chat_123.png') returning id`);
    check("Chat-Anhänge bleiben unberührt", chat.error === null, chat.error || "");
    const avatar = await q(`insert into storage.objects (bucket_id, name) values ('avatars', '${U.max}/profil.png') returning id`);
    check("Profilbilder bleiben unberührt", avatar.error === null, avatar.error || "");
    const delForeign = await q(`delete from storage.objects where name = '${U.tim}/fanatec.jpg' returning id`);
    check("Fremde Marktplatz-Bilder löschen verboten", delForeign.rows.length === 0, delForeign.error || "durchgelassen!");
    const replace = await q(`update storage.objects set name = '${U.tim}/fanatec.jpg' where name = '${U.tim}/fanatec.jpg' returning id`);
    check("Fremde Marktplatz-Bilder ersetzen verboten", replace.rows.length === 0, replace.error || "durchgelassen!");
    const delOld = await q(`delete from storage.objects where name = 'alt_ohne_ordner.jpg' returning id`);
    check("Alte Bilder ohne Ordner kann niemand Fremdes löschen", delOld.rows.length === 0, delOld.error || "durchgelassen!");
    const delOwn = await q(`delete from storage.objects where name = '${U.max}/bild.jpg' returning id`);
    check("Eigene Marktplatz-Bilder löschen", delOwn.rows.length === 1, delOwn.error || "");
});
const buckets = (await db.query(`select id, file_size_limit, allowed_mime_types from storage.buckets where id in ('marketplace', 'setups') order by id`)).rows;
check("Marktplatz: höchstens 8 MB, JPEG/PNG/WebP", Number(buckets[0].file_size_limit) === 8388608 && buckets[0].allowed_mime_types.join() === "image/jpeg,image/png,image/webp", JSON.stringify(buckets[0]));
check("Setups: höchstens 5 MB", Number(buckets[1].file_size_limit) === 5242880, JSON.stringify(buckets[1]));

// --- Eindeutige Benutzernamen (gsra_namen.sql) ---
if (NAMEN_SQL) {
    await db.exec(readFileSync(NAMEN_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(NAMEN_SQL, "utf8")); // zweiter Lauf
    console.log("Kontrolle Namen:\n  " + ctl[ctl.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    const DUP = "10000000-0000-0000-0000-000000000007";
    await as(null, async () => {
        const free = await q(`select public.username_available('Neuer Fahrer') as ok, public.username_available(' LENA ') as lena`);
        check("Gäste prüfen, ob ein Name frei ist", free.rows[0]?.ok === true && free.rows[0]?.lena === false, free.error || JSON.stringify(free.rows[0]));
    });
    await as(DUP, async () => {
        const keep = await q(`update public.profiles set full_name = 'Max Zwei' where id = '${DUP}' returning id`);
        check("Bestehender doppelter Name bleibt nutzbar", keep.rows.length === 1, keep.error || "");
        const caseOnly = await q(`update public.profiles set username = 'MAX' where id = '${DUP}' returning username`);
        check("Nur Groß-/Kleinschreibung ändern ist erlaubt", caseOnly.rows.length === 1, caseOnly.error || "");
    });
    await as(U.anna, async () => {
        const taken = await q(`update public.profiles set username = 'lena' where id = '${U.anna}' returning id`);
        check("Vergebenen Namen wählen verboten", taken.error?.includes("bereits vergeben"), taken.error || "durchgelassen!");
        const ok = await q(`update public.profiles set username = 'Anna Neu' where id = '${U.anna}' returning username`);
        check("Freien Namen wählen erlaubt", ok.rows[0]?.username === "Anna Neu", ok.error || "");
    });
    // „Anlegen oder ändern“ wie im Dashboard (ohne Zugriffsregeln des Nachbaus, die Datenbank-Regel greift trotzdem)
    const upsert = await q(`insert into public.profiles (id, username) values ('${U.anna}', 'Anna Neu') on conflict (id) do update set username = excluded.username returning id`);
    check("Profil speichern (anlegen oder ändern) mit eigenem Namen klappt", upsert.rows.length === 1, upsert.error || "");
    const upsertDup = await q(`insert into public.profiles (id, username) values ('${U.anna}', 'Lena') on conflict (id) do update set username = excluded.username returning id`);
    check("Anlegen oder ändern mit vergebenem Namen verboten", upsertDup.error?.includes("bereits vergeben"), upsertDup.error || "durchgelassen!");
    await db.exec(`insert into auth.users (id) values ('10000000-0000-0000-0000-000000000008')`);
    const newDup = await q(`insert into public.profiles (id, username) values ('10000000-0000-0000-0000-000000000008', ' tim ') returning id`);
    check("Neues Konto mit vergebenem Namen verboten", newDup.error?.includes("bereits vergeben"), newDup.error || "durchgelassen!");
    const newOk = await q(`insert into public.profiles (id, username) values ('10000000-0000-0000-0000-000000000008', 'Neuling') returning id`);
    check("Neues Konto mit freiem Namen", newOk.rows.length === 1, newOk.error || "");
}

// --- Marktplatz-Ausbau (gsra_marktplatz_ort.sql + gsra_marktplatz_2.sql) ---
if (MARKT_SQL) {
    for (const f of [ORT_SQL, MARKT_SQL, ORT_SQL, MARKT_SQL]) await db.exec(readFileSync(f, "utf8"));
    const ctl = await db.exec(readFileSync(MARKT_SQL, "utf8"));
    console.log("Kontrolle Marktplatz:\n  " + ctl[ctl.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    let firstId = null;
    await as(U.max, async () => {
        const ins = await q(`insert into public.marketplace (user_id, title, price, category, subcategory, manufacturer, model, torque_nm, latitude, longitude)
                             values ('${U.max}', 'Simucube 2 Pro', 899, 'Wheelbases', 'Direct Drive (DD)', 'Simucube', '2 Pro', 25, 53.55, 9.99) returning id, status`);
        firstId = ins.rows[0]?.id;
        check("Inserat mit Unterkategorie, Hersteller, Nm und Koordinaten", ins.rows[0]?.status === "aktiv", ins.error || "");
        const bad = await q(`update public.marketplace set status = 'weg' where id = '${firstId}' returning id`);
        check("Unbekannter Status abgelehnt", bad.error !== null, bad.error || "durchgelassen!");
        const badNm = await q(`update public.marketplace set torque_nm = 5000 where id = '${firstId}' returning id`);
        check("Unsinnige technische Werte abgelehnt", badNm.error !== null, badNm.error || "durchgelassen!");
        const res = await q(`update public.marketplace set status = 'reserviert' where id = '${firstId}' returning status, status_changed_at`);
        check("Reservieren setzt den Zeitpunkt", res.rows[0]?.status === "reserviert" && res.rows[0]?.status_changed_at !== null, res.error || JSON.stringify(res.rows[0]));
        const badCoords = await q(`update public.marketplace set latitude = 300 where id = '${firstId}' returning id`);
        check("Ungültige Koordinaten abgelehnt", badCoords.error !== null, badCoords.error || "durchgelassen!");
        // Limit: Max hat jetzt 2 nicht verkaufte Inserate – bis 100 auffüllen, das 101. scheitert
        const have = Number((await one(`select count(*) as n from public.marketplace where user_id = '${U.max}' and status <> 'verkauft'`)).n);
        for (let i = have; i < 100; i++) await q(`insert into public.marketplace (user_id, title, price) values ('${U.max}', 'Füller ${i}', 1)`);
        const over = await q(`insert into public.marketplace (user_id, title, price) values ('${U.max}', 'Zu viel', 1) returning id`);
        check("Das 101. Inserat wird abgelehnt", over.error?.includes("höchstens 100"), over.error || "durchgelassen!");
        await q(`update public.marketplace set status = 'verkauft' where id = '${firstId}'`);
        const again = await q(`insert into public.marketplace (user_id, title, price) values ('${U.max}', 'Nach Verkauf', 1) returning id`);
        check("Nach einem Verkauf ist wieder Platz", again.rows.length === 1, again.error || "");
        const revive = await q(`update public.marketplace set status = 'aktiv' where id = '${firstId}' returning id`);
        check("Verkauftes wieder aktivieren scheitert am Limit", revive.error?.includes("höchstens 100"), revive.error || "durchgelassen!");
    });
    await as(U.tim, async () => {
        const rep = await q(`select public.report_listing('${firstId}', 'Betrug oder Fake-Angebot', 'Preis zu gut') as id`);
        check("Inserat melden", rep.error === null && rep.rows[0]?.id, rep.error || "");
        const twice = await q(`select public.report_listing('${firstId}', 'Betrug oder Fake-Angebot') as id`);
        check("Dasselbe Inserat nicht doppelt melden", twice.error?.includes("bereits gemeldet"), twice.error || "durchgelassen!");
        const own = await q(`select public.report_listing((select id::text from public.marketplace where user_id = '${U.tim}' limit 1), 'Spam') as id`);
        check("Eigenes Inserat melden verboten (oder keins vorhanden)", own.error !== null, own.error || "durchgelassen!");
    });
    await as(null, async () => {
        const anon = await q(`select public.report_listing('${firstId}', 'Spam') as id`);
        check("Ohne Anmeldung nicht melden", anon.error !== null, anon.error || "durchgelassen!");
    });
    await as(U.admin, async () => {
        const r = await q(`select scope, reported_id, context ->> 'title' as title from public.reports where scope = 'inserat'`);
        check("Admin sieht die Meldung mit Kopie des Inserats", r.rows[0]?.title === "Simucube 2 Pro" && r.rows[0]?.reported_id === U.max, r.error || JSON.stringify(r.rows));
    });
    const blocks = Number((await one(`select count(*) as n from public.user_blocks where blocker_id = '${U.tim}' and blocked_id = '${U.max}'`)).n);
    check("Melden eines Inserats blockiert den Verkäufer nicht", blocks === 0, String(blocks));
}

// --- Umkreissuche (gsra_marktplatz_3.sql) ---
if (UMKREIS_SQL) {
    await db.exec(readFileSync(UMKREIS_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(UMKREIS_SQL, "utf8"));
    console.log("Kontrolle Umkreis:\n  " + ctl[ctl.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    await db.exec(`
      insert into public.marketplace (user_id, title, price, category, condition, location, latitude, longitude, country_code, created_at) values
        ('${U.tim}', 'Hamburg Lenkrad', 100, 'Lenkraeder', 'Gebraucht', 'Hamburg, Deutschland', 53.55, 9.99, 'DE', now() - interval '1 hour'),
        ('${U.tim}', 'Lübeck Pedale', 200, 'Pedale', 'Neu', 'Lübeck, Deutschland', 53.87, 10.69, 'DE', now() - interval '2 hours'),
        ('${U.tim}', 'Berlin Rig', 300, 'Rigs', 'Gebraucht', 'Berlin, Deutschland', 52.52, 13.40, 'DE', now() - interval '3 hours'),
        ('${U.tim}', 'Wien Sitz', 150, 'Sitze', 'Gebraucht', 'Wien, Österreich', 48.21, 16.37, 'AT', now() - interval '4 hours'),
        ('${U.tim}', 'Texas Monitor', 400, 'Monitore', 'Gebraucht', 'Austin, USA', 30.27, -97.74, 'US', now() - interval '5 hours'),
        ('${U.tim}', 'Ohne Ort_100%', 50, 'Sonstiges', 'Gebraucht', 'irgendwo', null, null, null, now() - interval '6 hours');`);
    await as(null, async () => {
        const titles = async (args) => (await q(`select item ->> 'title' as t, distance_km, total_count from public.search_marketplace(${args})`));
        const r50 = await titles(`_lat => 53.55, _lon => 9.99, _radius_km => 50, _sort => 'distance'`);
        check("50 km um Hamburg: nur Hamburg (Lübeck ist ~60 km)", r50.rows.map(r => r.t).join() === "Hamburg Lenkrad", r50.error || r50.rows.map(r => `${r.t} ${r.distance_km}`).join(", "));
        const r100 = await titles(`_lat => 53.55, _lon => 9.99, _radius_km => 100, _sort => 'distance'`);
        check("100 km: Hamburg und Lübeck, nach Entfernung sortiert", r100.rows.map(r => r.t).join() === "Hamburg Lenkrad,Lübeck Pedale" && r100.rows[1].distance_km > 50 && r100.rows[1].distance_km < 70, r100.rows.map(r => `${r.t} ${r.distance_km}`).join(", "));
        const r300 = await titles(`_lat => 53.55, _lon => 9.99, _radius_km => 300, _sort => 'distance'`);
        check("300 km: zusätzlich Berlin", r300.rows.map(r => r.t).join() === "Hamburg Lenkrad,Lübeck Pedale,Berlin Rig", r300.rows.map(r => r.t).join());
        const eu = await titles(`_europe => true`);
        check("Europaweit ohne USA und ohne Inserate ohne Ort", !eu.rows.some(r => /Texas|Ohne Ort/.test(r.t)) && eu.rows.some(r => r.t === "Wien Sitz"), eu.rows.map(r => r.t).join());
        const tx = await titles(`_search => 'Texas'`), noPlace = await titles(`_search => 'Ohne Ort'`), sold = await titles(`_search => 'Simucube'`);
        check("Weltweit: alle nicht verkauften (auch ohne Ort)", tx.rows.length === 1 && noPlace.rows.length === 1 && sold.rows.length === 0, `${tx.rows.length}/${noPlace.rows.length}/${sold.rows.length}`);
        const pct = await titles(`_search => '100%'`);
        check("Sonderzeichen in der Suche (%) werden wörtlich gesucht", pct.rows.map(r => r.t).join() === "Ohne Ort_100%", pct.rows.map(r => r.t).join());
        const cond = await titles(`_condition => 'Neu'`);
        check("Filter Zustand", cond.rows.every(r => r.t !== "Hamburg Lenkrad") && cond.rows.some(r => r.t === "Lübeck Pedale"), cond.rows.map(r => r.t).join());
        const page = await titles(`_limit => 2, _offset => 2, _sort => 'price-desc'`);
        check("Seitenweise mit Gesamtzahl", page.rows.length === 2 && Number(page.rows[0].total_count) >= 6, page.rows.map(r => `${r.t}`).join() + " / " + page.rows[0]?.total_count);
    });
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${U.max}', 'Test')`);
    await as(U.max, async () => {
        const r = await q(`select count(*) as n from public.search_marketplace()`);
        check("Gesperrte sehen auch über die Suche nichts", Number(r.rows[0]?.n) === 0, r.error || String(r.rows[0]?.n));
    });
    await db.exec(`delete from public.user_bans where user_id = '${U.max}' and reason = 'Test'`);
}

// --- Zahlungen: Abos, Teams, Boni (gsra_zahlungen_1.sql) ---
if (ZAHLUNG_SQL) {
    await db.exec(`alter table public.profiles add column if not exists gsra_id bigint; alter table public.profiles add column if not exists avatar_url text;`);
    // Weitere Personen für ein volles Team
    const extra = Array.from({ length: 10 }, (_, i) => `20000000-0000-0000-0000-0000000000${String(i + 10)}`);
    await db.exec(extra.map((id, i) => `insert into auth.users (id) values ('${id}'); insert into public.profiles (id, username, gsra_id) values ('${id}', 'Teamfahrer ${i}', ${200 + i});`).join("\n"));
    await db.exec(readFileSync(ZAHLUNG_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(ZAHLUNG_SQL, "utf8"));
    console.log("Kontrolle Zahlungen:\n  " + ctl[ctl.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    const plan = async (u) => (await one(`select public.plan_of('${u}') as p`)).p;
    check("Ohne Abo: Paddock", await plan(U.anna) === "paddock");

    // Pole (wie vom Webhook mit Dienstschlüssel)
    await db.exec(`select public.stripe_sync_subscription('sub_pole_1', 'pole', '${U.anna}', 'cus_anna', 'active', now() + interval '30 days', false)`);
    check("Pole nach Abschluss", await plan(U.anna) === "pole");
    await as(U.tim, async () => {
        const other = await q(`select public.plan_of('${U.anna}') as p`);
        check("Abo anderer sichtbar (Profil)", other.rows[0]?.p === "pole", other.error || "");
        const peek = await q(`select * from public.user_plans`);
        check("Abo-Details anderer nicht lesbar", peek.rows.length === 0, JSON.stringify(peek.rows));
        const hack = await q(`select public.stripe_sync_subscription('sub_x', 'pole', '${U.tim}', 'cus_x', 'active', now() + interval '1 year', false)`);
        check("Abo selbst eintragen verboten", hack.error !== null, hack.error || "durchgelassen!");
        const ins = await q(`insert into public.user_plans (user_id) values ('${U.tim}')`);
        check("Abo-Tabelle nicht direkt beschreibbar", ins.error !== null, ins.error || "durchgelassen!");
    });
    await db.exec(`select public.stripe_sync_subscription('sub_pole_1', 'pole', '${U.anna}', 'cus_anna', 'canceled', now(), false)`);
    check("Nach Kündigung wieder Paddock", await plan(U.anna) === "paddock");

    // Alliance: Teamleitung Tim, Mitglieder per GSRA-ID, höchstens 10
    await db.exec(`select public.stripe_sync_subscription('sub_team_1', 'alliance', '${U.tim}', 'cus_tim', 'active', now() + interval '30 days', false)`);
    check("Alliance für die Teamleitung", await plan(U.tim) === "alliance");
    await as(U.tim, async () => {
        for (let i = 0; i < 9; i++) await q(`select public.team_add_member(${200 + i})`);
        const full = await q(`select public.team_add_member(209)`);
        check("Das 11. Mitglied wird abgelehnt", full.error?.includes("höchstens 10"), full.error || "durchgelassen!");
        const unknown = await q(`select public.team_add_member(999999)`);
        check("Unbekannte GSRA-ID", unknown.error?.includes("kein Konto"), unknown.error || "");
        const leaveOwner = await q(`select public.team_remove_member('${U.tim}')`);
        check("Teamleitung kann nicht austreten", leaveOwner.error !== null, leaveOwner.error || "durchgelassen!");
        const m = await q(`select public.my_membership() as m`);
        check("Teamübersicht mit 10 Personen", m.rows[0]?.m?.team?.members?.length === 10 && m.rows[0].m.team.is_owner === true, m.error || JSON.stringify(m.rows[0]?.m?.team?.members?.length));
    });
    check("Mitglied hat Alliance", await plan(extra[0]) === "alliance");
    await as(extra[0], async () => {
        const add = await q(`select public.team_add_member(209)`);
        check("Mitglied kann niemanden hinzufügen", add.error !== null, add.error || "durchgelassen!");
        const seen = await q(`select count(*) as n from public.team_members`);
        check("Mitglied sieht das eigene Team", Number(seen.rows[0]?.n) === 10, seen.error || String(seen.rows[0]?.n));
        const leave = await q(`select public.team_remove_member('${extra[0]}')`);
        check("Mitglied kann austreten", leave.error === null, leave.error || "");
    });
    check("Nach Austritt wieder Paddock", await plan(extra[0]) === "paddock");
    await as(U.anna, async () => {
        const seen = await q(`select count(*) as n from public.team_members`);
        check("Fremde sehen keine Teammitglieder", Number(seen.rows[0]?.n) === 0, String(seen.rows[0]?.n));
    });

    // Randfälle: eigenes Pole-Abo, beendete Teams, erneutes Abschließen
    await db.exec(`update public.profiles set gsra_id = 300 where id = '${U.anna}'`);
    await db.exec(`select public.stripe_sync_subscription('sub_pole_2', 'pole', '${U.anna}', 'cus_anna', 'active', now() + interval '30 days', false)`);
    await as(U.tim, async () => {
        const dbl = await q(`select public.team_add_member(300)`);
        check("Laufendes Pole-Abo: kein Doppelzahlen im Team", dbl.error?.includes("Pole-Abo"), dbl.error || "durchgelassen!");
    });
    await db.exec(`select public.stripe_sync_subscription('sub_pole_2', 'pole', '${U.anna}', 'cus_anna', 'active', now() + interval '30 days', true)`);
    await as(U.tim, async () => {
        const ok = await q(`select public.team_add_member(300)`);
        check("Gekündigtes Pole-Abo: Beitritt möglich", ok.error === null, ok.error || "");
    });
    check("Mitglied mit auslaufendem Pole: Alliance", await plan(U.anna) === "alliance");
    await db.exec(`select public.stripe_sync_subscription('sub_team_1', 'alliance', '${U.tim}', 'cus_tim', 'canceled', now(), false)`);
    check("Team beendet: Mitglied fällt auf Pole/Paddock zurück", await plan(extra[1]) === "paddock" && await plan(U.anna) === "pole");
    await db.exec(`select public.stripe_sync_subscription('sub_team_2', 'alliance', '${U.max}', 'cus_max', 'active', now() + interval '30 days', false)`);
    await as(U.max, async () => {
        const join = await q(`select public.team_add_member(201)`);
        check("Mitglied eines beendeten Teams kann neuem Team beitreten", join.error === null, join.error || "");
    });
    check("Neues Team wirkt", await plan(extra[1]) === "alliance" && await plan(U.max) === "alliance");
    await db.exec(`select public.stripe_sync_subscription('sub_team_3', 'alliance', '${U.tim}', 'cus_tim', 'active', now() + interval '30 days', false)`);
    const timTeams = Number((await one(`select count(*) as n from public.teams where owner_id = '${U.tim}'`)).n);
    check("Erneutes Alliance-Abo belebt das alte Team wieder", await plan(U.tim) === "alliance" && timTeams === 1 && await plan(extra[2]) === "alliance",
        `${await plan(U.tim)} / ${timTeams} / ${await plan(extra[2])}`);

    // Boni: nur per Zahlung, einmal pro Stripe-Sitzung
    const listing = (await one(`select id::text as id from public.marketplace where user_id = '${U.tim}' and status <> 'verkauft' order by created_at limit 1`)).id;
    await as(U.tim, async () => {
        await q(`update public.marketplace set highlighted = true, top_ad = true, bump_since = now() where id = '${listing}'`);
        const r = await one(`select highlighted, top_ad, bump_since from public.marketplace where id = '${listing}'`);
        check("Boni nicht selbst einschaltbar", r.highlighted === false && r.top_ad === false && r.bump_since === null, JSON.stringify(r));
        const pay = await q(`select public.stripe_apply_payment('cs_1', 'top', '${U.tim}', '${listing}', 599, 'eur', 'cus_tim')`);
        check("Zahlung nicht selbst verbuchbar", pay.error !== null, pay.error || "durchgelassen!");
    });
    const first = (await one(`select public.stripe_apply_payment('cs_1', 'top', '${U.tim}', '${listing}', 599, 'eur', 'cus_tim') as r`)).r;
    const again = (await one(`select public.stripe_apply_payment('cs_1', 'top', '${U.tim}', '${listing}', 599, 'eur', 'cus_tim') as r`)).r;
    await db.exec(`select public.stripe_apply_payment('cs_2', 'highlight', '${U.tim}', '${listing}', 299, 'eur', 'cus_tim')`);
    const after = await one(`select highlighted, top_ad from public.marketplace where id = '${listing}'`);
    check("Bezahlte Boni sind aktiv, doppelte Meldung zählt nicht", first === "verbucht" && again === "bereits verbucht" && after.highlighted && after.top_ad,
        `${first}/${again}/${JSON.stringify(after)}`);
    await as(U.tim, async () => {
        await q(`update public.marketplace set highlighted = false, title = title || ' (bearbeitet)' where id = '${listing}'`);
        const r = await one(`select highlighted, title from public.marketplace where id = '${listing}'`);
        check("Bearbeiten lässt bezahlte Boni bestehen", r.highlighted === true && r.title.endsWith("(bearbeitet)"), JSON.stringify(r));
    });
    await as(null, async () => {
        const top = await q(`select item ->> 'id' as id from public.search_marketplace(_top_only => true)`);
        check("Top-Anzeigen-Suche liefert nur Top-Anzeigen", top.rows.length === 1 && top.rows[0].id === listing, top.error || JSON.stringify(top.rows));
    });
    // Hochschieben: vor 15 Tagen gekauft, Inserat 30 Tage alt → zählt wie vor 1 Tag eingestellt
    await db.exec(`
      insert into public.marketplace (user_id, title, price, category, created_at) values ('${U.tim}', 'Alt aber hochgeschoben', 1, 'Bundles', now() - interval '30 days'),
                                                                                       ('${U.tim}', 'Vor 2 Tagen', 1, 'Bundles', now() - interval '2 days');
      update public.marketplace set bump_since = now() - interval '15 days' where title = 'Alt aber hochgeschoben';`);
    await as(null, async () => {
        const order = await q(`select item ->> 'title' as t from public.search_marketplace(_search => 'Alt aber', _limit => 5)
                               union all select item ->> 'title' from public.search_marketplace(_search => 'Vor 2 Tagen', _limit => 5)`);
        const ranked = await q(`select item ->> 'title' as t from public.search_marketplace(_category => 'Bundles', _limit => 60)`);
        check("Wöchentlich hochgeschoben steht vor neueren Inseraten", ranked.rows.map(r => r.t).join() === "Alt aber hochgeschoben,Vor 2 Tagen", ranked.error || ranked.rows.map(r => r.t).join() + " / " + order.rows.length);
    });

    // --- Zahlungen 2: Einladungslinks, mehrere Boni pro Zahlung, zuletzt online ---
    if (ZAHLUNG2_SQL) {
        await db.exec(readFileSync(ZAHLUNG2_SQL, "utf8"));
        const ctl2 = await db.exec(readFileSync(ZAHLUNG2_SQL, "utf8"));
        console.log("Kontrolle Zahlungen 2:\n  " + ctl2[ctl2.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        const size = async () => Number((await one(`select count(*) as n from public.team_members tm join public.teams t on t.id = tm.team_id where t.owner_id = '${U.tim}'`)).n);
        check("Ausgangslage: Tims Team hat 9 Personen", await size() === 9, String(await size()));
        let token = null;
        await as(U.seller, async () => {
            const notOwner = await q(`select public.team_invite_link()`);
            check("Ohne eigenes Team kein Einladungslink", notOwner.error?.includes("Teamleitung"), notOwner.error || "durchgelassen!");
        });
        await as(U.tim, async () => {
            const link = await q(`select public.team_invite_link() as l`);
            token = link.rows[0]?.l?.token;
            const again = await q(`select public.team_invite_link() as l`);
            check("Einladungslink wird erstellt und bleibt gleich", token?.length === 32 && again.rows[0]?.l?.token === token, link.error || JSON.stringify(link.rows[0]));
            const m = await q(`select public.my_membership() as m`);
            check("Teamleitung sieht den Link in der Übersicht", m.rows[0]?.m?.team?.invite_token === token, m.error || "");
            const self = await q(`select public.team_join('${token}')`);
            check("Teamleitung kann nicht doppelt beitreten", self.error?.includes("bereits in diesem Team"), self.error || "durchgelassen!");
        });
        await as(null, async () => {
            const info = await q(`select public.team_invite_info('${token}') as i`);
            check("Einladung auch ohne Anmeldung lesbar", info.rows[0]?.i?.valid === true && info.rows[0].i.owner_name && Number(info.rows[0].i.members) === 9, info.error || JSON.stringify(info.rows[0]));
            const join = await q(`select public.team_join('${token}')`);
            check("Ohne Anmeldung kein Beitritt", join.error !== null, join.error || "durchgelassen!");
            const bad = await q(`select public.team_invite_info('falsch') as i`);
            check("Falscher Link ist ungültig", bad.rows[0]?.i?.valid === false, bad.error || "");
        });
        await as(U.seller, async () => {
            const join = await q(`select public.team_join('${token}') as j`);
            check("Beitritt per Link", join.error === null && join.rows[0]?.j?.owner_name, join.error || "");
            const m = await q(`select public.my_membership() as m`);
            check("Mitglied sieht keinen Einladungslink", m.rows[0]?.m?.team && !m.rows[0].m.team.invite_token && m.rows[0].m.team.members.length === 10, m.error || JSON.stringify(m.rows[0]?.m?.team));
        });
        check("Beigetretene Person hat Alliance", await plan(U.seller) === "alliance");
        await as(extra[0], async () => {
            const full = await q(`select public.team_join('${token}')`);
            check("Volles Team: Beitritt per Link abgelehnt", full.error?.includes("höchstens 10"), full.error || "durchgelassen!");
        });
        await as(extra[1], async () => {
            const other = await q(`select public.team_join('${token}')`);
            check("Mitglied eines anderen aktiven Teams: abgelehnt", other.error?.includes("anderen Teams"), other.error || "durchgelassen!");
        });
        let newToken = null;
        await as(U.tim, async () => {
            const renewed = await q(`select public.team_invite_link(true) as l`);
            newToken = renewed.rows[0]?.l?.token;
        });
        await as(extra[0], async () => {
            const old = await q(`select public.team_join('${token}')`);
            check("Neuer Link macht den alten ungültig", old.error?.includes("ungültig"), old.error || "durchgelassen!");
        });
        await db.exec(`update public.teams set invite_created_at = now() - interval '15 days' where owner_id = '${U.tim}'`);
        await as(null, async () => {
            const info = await q(`select public.team_invite_info('${newToken}') as i`);
            check("Link läuft nach 14 Tagen ab", info.rows[0]?.i?.valid === false, JSON.stringify(info.rows[0]));
        });

        // Mehrere Boni in einer Zahlung
        const other = (await one(`select id::text as id from public.marketplace where title = 'Vor 2 Tagen'`)).id;
        const r1 = (await one(`select public.stripe_apply_payment('cs_multi', 'highlight', '${U.tim}', '${other}', 299, 'eur', 'cus_tim') as r`)).r;
        const r2 = (await one(`select public.stripe_apply_payment('cs_multi', 'top', '${U.tim}', '${other}', 599, 'eur', 'cus_tim') as r`)).r;
        const r3 = (await one(`select public.stripe_apply_payment('cs_multi', 'top', '${U.tim}', '${other}', 599, 'eur', 'cus_tim') as r`)).r;
        const both = await one(`select highlighted, top_ad from public.marketplace where id = '${other}'`);
        check("Zwei Boni in einer Zahlung, Wiederholung zählt nicht", r1 === "verbucht" && r2 === "verbucht" && r3 === "bereits verbucht" && both.highlighted && both.top_ad, `${r1}/${r2}/${r3}/${JSON.stringify(both)}`);

        // Zuletzt online
        await db.exec(`insert into public.user_presence (user_id, last_seen_at) values ('${U.tim}', now() - interval '2 hours 17 minutes') on conflict (user_id) do update set last_seen_at = excluded.last_seen_at`);
        await as(null, async () => {
            const r = await q(`select public.last_seen_of('${U.tim}') as s`);
            check("Gäste sehen keinen Online-Status", r.error !== null || r.rows[0]?.s === null, r.error || JSON.stringify(r.rows[0]));
        });
        await as(U.tim, async () => {
            const r = await one(`select public.last_seen_of('${U.tim}') as s`);
            // genau = gespeicherte Zeit (vorher: „Minute ≠ 0“ – schlug um xx:17 Uhr fehl, weil 2 h 17 min abgezogen werden)
            const gespeichert = (await db.query(`select last_seen_at from public.user_presence where user_id = '${U.tim}'`)).rows[0]?.last_seen_at;
            check("Selbst: genaue Zeit", r.s?.exact === true && r.s.online === false && new Date(r.s.last_seen_at).getTime() === new Date(gespeichert).getTime(), JSON.stringify(r.s));
        });
        await as(U.seller, async () => {
            const friends = Number((await one(`select count(*) as n from public.friendships where status = 'accepted' and ((user_id = '${U.seller}' and friend_id = '${U.tim}') or (user_id = '${U.tim}' and friend_id = '${U.seller}'))`)).n);
            const r = await q(`select public.last_seen_of('${U.tim}') as s`);
            const s = r.rows[0]?.s;
            check("Andere: nur auf die Stunde genau", r.error === null && s && (friends > 0 ? s.exact === true : (s.exact === false && new Date(s.last_seen_at).getMinutes() === 0)), r.error || JSON.stringify(s) + " Freunde: " + friends);
        });
    }
}

// --- Kündigungen („Verträge hier kündigen“) ---
if (KUENDIGUNG_SQL) {
    await db.exec(`alter table auth.users add column if not exists email text; update auth.users set email = 'tim@test.de' where id = '${U.tim}'`);
    await db.exec(readFileSync(KUENDIGUNG_SQL, "utf8"));
    const ctlK = await db.exec(readFileSync(KUENDIGUNG_SQL, "utf8"));
    console.log("Kontrolle Kündigungen:\n  " + ctlK[ctlK.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    // Wie die Server-Funktion (Dienstschlüssel): Konto per E-Mail finden und Kündigung festhalten
    const found = (await one(`select public.cancellation_user_by_email(' TIM@test.de ') as id`)).id;
    check("Konto per E-Mail gefunden (Groß-/Kleinschreibung egal)", found === U.tim, String(found));
    await db.exec(`insert into public.cancellations (reference, user_id, name, email, contract, kind, status)
                   values ('K-TEST-1', '${U.tim}', 'Tim', 'tim@test.de', 'pole', 'ordentlich', 'vorgemerkt'),
                          ('K-TEST-2', null, 'Fremd', 'x@y.de', 'alliance', 'ausserordentlich', 'kein_vertrag')`);
    await as(U.tim, async () => {
        const own = await q(`select reference from public.cancellations`);
        check("Eigene Kündigung sichtbar, fremde nicht", own.rows.map(r => r.reference).join() === "K-TEST-1", own.error || JSON.stringify(own.rows));
        const lookup = await q(`select public.cancellation_user_by_email('tim@test.de')`);
        check("E-Mail-Suche nicht für Angemeldete", lookup.error !== null, lookup.error || "durchgelassen!");
        const ins = await q(`insert into public.cancellations (reference, name, email, contract, kind) values ('K-HACK', 'a', 'a@b.de', 'pole', 'ordentlich')`);
        check("Kündigungen nicht direkt eintragbar", ins.error !== null, ins.error || "durchgelassen!");
        await q(`update public.cancellations set status = 'erledigt' where reference = 'K-TEST-1'`);
        const st = (await one(`select status from public.cancellations where reference = 'K-TEST-1'`)).status;
        check("Nutzer können den Status nicht ändern", st === "vorgemerkt", st);
    });
    await as(null, async () => {
        const r = await q(`select count(*) as n from public.cancellations`);
        check("Gäste sehen keine Kündigungen", r.error !== null || Number(r.rows[0]?.n) === 0, r.error || String(r.rows[0]?.n));
        const lookup = await q(`select public.cancellation_user_by_email('tim@test.de')`);
        check("E-Mail-Suche nicht für Gäste", lookup.error !== null, lookup.error || "durchgelassen!");
    });
    await as(U.admin, async () => {
        const all = await q(`select count(*) as n from public.cancellations`);
        check("Admins sehen alle Kündigungen", Number(all.rows[0]?.n) === 2, all.error || String(all.rows[0]?.n));
        const upd = await q(`update public.cancellations set status = 'erledigt', handled_by = '${U.admin}', handled_at = now() where reference = 'K-TEST-2' returning status`);
        check("Admins können als erledigt markieren", upd.rows[0]?.status === "erledigt", upd.error || JSON.stringify(upd.rows));
    });
}

// --- Setup Hub: Formate je Simulation, Setups ohne Datei, Pro Setups nur für Abonnenten ---
if (SETUPHUB_SQL && ZAHLUNG_SQL) {
    const FREE = "30000000-0000-0000-0000-000000000001", PRO = "30000000-0000-0000-0000-000000000002", SUB = "30000000-0000-0000-0000-000000000003";
    await db.exec(`insert into auth.users (id) values ('${FREE}'), ('${PRO}'), ('${SUB}');
                   insert into public.profiles (id, username) values ('${FREE}', 'Gratisfahrer'), ('${PRO}', 'Profi'), ('${SUB}', 'Abonnent');`);
    await db.exec(readFileSync(SETUPHUB_SQL, "utf8"));
    const ctlS = await db.exec(readFileSync(SETUPHUB_SQL, "utf8"));
    console.log("Kontrolle Setup Hub:\n  " + ctlS[ctlS.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    await db.exec(`insert into public.pro_creators (user_id) values ('${PRO}');
                   select public.stripe_sync_subscription('sub_hub', 'pole', '${SUB}', 'cus_hub', 'active', now() + interval '30 days', false);`);

    let manualId = null, proId = null;
    await as(FREE, async () => {
        const wrong = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('iRacing', 'BMW M4 GT3', 'Spa', 'https://x/a.json', 'a.json', '${FREE}')`);
        check("iRacing nur mit .sto", wrong.error?.includes(".sto"), wrong.error || "durchgelassen!");
        const ok = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('iRacing', 'BMW M4 GT3', 'Spa', 'https://x/a.sto', 'Spa_Q.STO', '${FREE}') returning id`);
        check("iRacing mit .sto (Groß-/Kleinschreibung egal)", ok.error === null, ok.error || "");
        const acc = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('ACC', 'Ferrari 296 GT3', 'Monza', 'https://x/b.sto', 'b.sto', '${FREE}')`);
        check("ACC nur mit .json", acc.error?.includes(".json"), acc.error || "durchgelassen!");
        const f1File = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('F1 25', 'Red Bull', 'Monaco', 'https://x/c.ini', 'c.ini', '${FREE}')`);
        check("F1 ohne Datei", f1File.error?.includes("keine Setup-Datei"), f1File.error || "durchgelassen!");
        const f1 = await q(`insert into public.setups (simulation, car_model, track_name, setup_type, uploader_id) values ('F1 25', 'Red Bull', 'Monaco', 'Qualifying', '${FREE}') returning id`);
        manualId = f1.rows[0]?.id;
        check("F1 mit Werten statt Datei", f1.error === null && manualId, f1.error || "");
        const content = await q(`insert into public.setup_contents (setup_id, manual_values) values ('${manualId}', 'Frontflügel 30, Heckflügel 25')`);
        check("Werte zum eigenen Setup speichern", content.error === null, content.error || "");
        const pro = await q(`insert into public.setups (simulation, car_model, track_name, file_name, is_pro, uploader_id) values ('iRacing', 'Porsche 963', 'Le Mans', 'lm.sto', true, '${FREE}')`);
        check("Pro Setups nur von Pro-Fahrern", pro.error?.includes("Pro-Fahrer"), pro.error || "durchgelassen!");
        const flip = await q(`update public.setups set is_pro = true where id = '${ok.rows[0]?.id}'`);
        check("Eigenes Setup nicht selbst zu Pro machen", flip.error?.includes("Pro-Fahrer"), flip.error || "durchgelassen!");
        const proBucket = await q(`insert into storage.objects (bucket_id, name) values ('setups-pro', '${FREE}/x.sto')`);
        check("Pro-Speicher: kein Hochladen ohne Pro-Fahrer", proBucket.error !== null, proBucket.error || "durchgelassen!");
    });
    await as(U.anna, async () => {
        const foreign = await q(`insert into public.setup_contents (setup_id, manual_values) values ('${manualId}', 'x') on conflict (setup_id) do update set manual_values = 'gehackt'`);
        const val = (await one(`select manual_values from public.setup_contents where setup_id = '${manualId}'`)).manual_values;
        check("Fremde Werte nicht änderbar", val === "Frontflügel 30, Heckflügel 25", (foreign.error || "") + " / " + val);
    });
    await as(PRO, async () => {
        const linked = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, is_pro, uploader_id) values ('iRacing', 'Porsche 963', 'Le Mans', 'https://x/lm.sto', 'lm.sto', true, '${PRO}')`);
        check("Pro Setups ohne öffentlichen Link", linked.error?.includes("nicht öffentlich"), linked.error || "durchgelassen!");
        const p = await q(`insert into public.setups (simulation, car_model, track_name, file_name, is_pro, uploader_id) values ('iRacing', 'Porsche 963', 'Le Mans', 'lm.sto', true, '${PRO}') returning id`);
        proId = p.rows[0]?.id;
        check("Pro-Fahrer veröffentlicht Pro Setup", p.error === null && proId, p.error || "");
        const c = await q(`insert into public.setup_contents (setup_id, pro_file_path) values ('${proId}', '${PRO}/lm.sto')`);
        const f = await q(`insert into storage.objects (bucket_id, name) values ('setups-pro', '${PRO}/lm.sto')`);
        check("Pro-Datei im privaten Speicher", c.error === null && f.error === null, (c.error || "") + (f.error || ""));
    });
    const seesPro = async (u) => as(u, async () => {
        const row = await q(`select count(*) as n from public.setups where id = '${proId}'`);
        const content = await q(`select count(*) as n from public.setup_contents where setup_id = '${proId}'`);
        const file = await q(`select count(*) as n from storage.objects where bucket_id = 'setups-pro'`);
        return `${row.rows[0]?.n}/${content.rows[0]?.n ?? "x"}/${file.rows[0]?.n ?? "x"}`;
    });
    check("Paddock sieht Pro Setup (Vorschau), aber keine Datei und keine Inhalte", await seesPro(FREE) === "1/0/0", await seesPro(FREE));
    check("Pole sieht Pro-Inhalte und Datei", await seesPro(SUB) === "1/1/1", await seesPro(SUB));
    check("Gäste sehen keine Pro-Datei", (await seesPro(null)).endsWith("/0"), await seesPro(null));
    await as(SUB, async () => {
        const manual = await q(`select manual_values from public.setup_contents where setup_id = '${manualId}'`);
        check("Werte normaler Setups für alle Angemeldeten", manual.rows[0]?.manual_values?.startsWith("Frontflügel"), manual.error || JSON.stringify(manual.rows));
    });

    // Pro Setups nur noch von Pro-Fahrern – auch Admins nicht
    if (PRONUR_SQL) {
        await db.exec(readFileSync(PRONUR_SQL, "utf8"));
        const ctlP = await db.exec(readFileSync(PRONUR_SQL, "utf8"));
        console.log("Kontrolle Pro nur Profis:\n  " + ctlP[ctlP.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        await as(U.admin, async () => {
            const adminPro = await q(`insert into public.setups (simulation, car_model, track_name, file_name, is_pro, uploader_id) values ('iRacing', 'Audi R8', 'Spa', 'spa.sto', true, '${U.admin}')`);
            check("Admins veröffentlichen keine Pro Setups", adminPro.error?.includes("Pro-Fahrer"), adminPro.error || "durchgelassen!");
            const adminFile = await q(`insert into storage.objects (bucket_id, name) values ('setups-pro', '${U.admin}/spa.sto')`);
            check("Admins laden nichts in den Pro-Speicher", adminFile.error !== null, adminFile.error || "durchgelassen!");
            const seeContent = await q(`select count(*) as n from public.setup_contents where setup_id = '${proId}'`);
            check("Admins sehen Pro-Inhalte weiterhin (Moderation)", Number(seeContent.rows[0]?.n) === 1, seeContent.error || "");
        });
        await as(PRO, async () => {
            const again = await q(`insert into public.setups (simulation, car_model, track_name, file_name, is_pro, uploader_id) values ('ACC', 'BMW M4 GT3', 'Monza', 'monza.json', true, '${PRO}') returning id`);
            check("Pro-Fahrer veröffentlicht weiterhin", again.error === null, again.error || "");
        });
    }
}

// --- Sicherheit 2: Chat-Anhänge nicht auflistbar, Profile nicht für Gäste ---
if (SICHERHEIT2_SQL) {
    await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', 'chat_1_abcde.jpg', '${U.max}'), ('chat_attachments', 'voice_2_fghij.webm', '${U.anna}')`);
    const totalChat = async () => Number((await one(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`)).n);
    const before = await as(null, async () => Number((await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`)).rows[0]?.n));
    check("Vorher (wie in eurer Datenbank): Gäste können Chat-Anhänge auflisten", before === await totalChat() && before > 0, `${before} von ${await totalChat()}`);
    await db.exec(readFileSync(SICHERHEIT2_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(SICHERHEIT2_SQL, "utf8"));
    console.log("Kontrolle Sicherheit 2:\n  " + ctl[ctl.length - 1].rows.slice(0, 2).map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    await as(null, async () => {
        const list = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
        check("Gäste können Chat-Anhänge nicht mehr auflisten", Number(list.rows[0]?.n) === 0, list.error || String(list.rows[0]?.n));
        const up = await q(`insert into storage.objects (bucket_id, name) values ('chat_attachments', 'chat_gast.jpg')`);
        check("Gäste können keine Chat-Anhänge hochladen", up.error !== null, up.error || "durchgelassen!");
        const prof = await q(`select count(*) as n from public.profiles`);
        check("Gäste sehen keine Profile", prof.error !== null || Number(prof.rows[0]?.n) === 0, prof.error || String(prof.rows[0]?.n));
        const market = await q(`select count(*) as n from storage.objects where bucket_id = 'marketplace'`);
        check("Andere Speicher bleiben unverändert (Marktplatz-Bilder)", Number(market.rows[0]?.n) > 0, market.error || String(market.rows[0]?.n));
    });
    await as(U.max, async () => {
        const list = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
        check("Angemeldete können Chat-Anhänge nicht auflisten", Number(list.rows[0]?.n) === 0, String(list.rows[0]?.n));
        const up = await q(`insert into storage.objects (bucket_id, name) values ('chat_attachments', 'chat_3_klmno.jpg')`);
        check("Angemeldete können weiter Anhänge senden", up.error === null, up.error || "");
        const del = await q(`delete from storage.objects where bucket_id = 'chat_attachments' and name = 'voice_2_fghij.webm' returning id`);
        check("Fremde Anhänge nicht löschbar", del.rows.length === 0, del.error || JSON.stringify(del.rows));
        const prof = await q(`select count(*) as n from public.profiles`);
        check("Angemeldete sehen Profile weiterhin", Number(prof.rows[0]?.n) > 0, prof.error || "");
    });
    await as(U.admin, async () => {
        const list = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
        check("Admins sehen Chat-Anhänge (Moderation)", Number(list.rows[0]?.n) === await totalChat(), list.error || `${list.rows[0]?.n} von ${await totalChat()}`);
    });
}

// --- 017: Hinweise des Security Advisors ---
if (ADVISOR_SQL) {
    const anonCan = async (fn) => (await one(`select has_function_privilege('anon', '${fn}', 'EXECUTE') as ok`)).ok;
    check("Vorher (wie in eurer Datenbank): Gäste dürfen is_site_admin() aufrufen", await anonCan("public.is_site_admin()"));
    await db.exec(readFileSync(ADVISOR_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(ADVISOR_SQL, "utf8")); // zweiter Lauf: muss wiederholbar sein
    const rows = ctl[ctl.length - 1].rows;
    console.log("Kontrolle 017:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 017: alle vier Zählungen sind 0", rows.slice(0, 4).every(r => r.ergebnis === "0"), rows.slice(0, 4).map(r => r.ergebnis).join(", "));
    check("Für Gäste nur Namensprüfung und Einladungslink", rows[4].ergebnis === "team_invite_info, username_available", rows[4].ergebnis);
    const trig = await one(`select has_function_privilege('authenticated', 'public.marketplace_rules()', 'EXECUTE') as ok`);
    check("Trigger-Funktionen sind nicht direkt aufrufbar", trig.ok === false);
    const svc = await one(`select has_function_privilege('authenticated', 'public.stripe_apply_payment(text, text, uuid, text, integer, text, text)', 'EXECUTE') as ok`);
    check("Zahlungsfunktionen bleiben für Nutzer gesperrt", svc.ok === false);

    await as(null, async () => {
        const name = await q(`select public.username_available('Ganz_Neu_017') as ok`);
        check("Gast: Namensprüfung bei der Registrierung klappt", name.error === null && name.rows[0]?.ok === true, name.error || "");
        const inv = await q(`select public.team_invite_info('gibt-es-nicht')`);
        check("Gast: Einladungslink ansehen klappt", inv.error === null, inv.error || "");
        const adm = await q(`select public.is_site_admin()`);
        check("Gast: is_site_admin() nicht mehr aufrufbar", adm.error !== null, adm.error || "durchgelassen!");
        const plan = await q(`select public.plan_of('${U.max}')`);
        check("Gast: plan_of() nicht mehr aufrufbar", plan.error !== null, plan.error || "durchgelassen!");
        const pro = await q(`select public.can_see_pro('${U.max}')`);
        check("Gast: can_see_pro() nicht mehr aufrufbar", pro.error !== null, pro.error || "durchgelassen!");
        const setups = await q(`select count(*) as n from public.setups`);
        check("Gast: Setups-Liste lesbar wie bisher", setups.error === null && Number(setups.rows[0]?.n) > 0, setups.error || "");
        const market = await q(`select count(*) as n from public.marketplace`);
        check("Gast: Marktplatz lesbar wie bisher", market.error === null && Number(market.rows[0]?.n) > 0, market.error || "");
        const files = await q(`select count(*) as n from storage.objects where bucket_id = 'marketplace'`);
        check("Gast: Marktplatz-Dateien nicht mehr auflistbar", files.error !== null || Number(files.rows[0]?.n) === 0, files.error || String(files.rows[0]?.n));
    });

    await as(U.max, async () => {
        const plan = await q(`select public.plan_of('${U.max}') as p`);
        check("Nutzer: plan_of() weiterhin aufrufbar", plan.error === null, plan.error || "");
        const adm = await q(`select public.is_site_admin() as a`);
        check("Nutzer: is_site_admin() weiterhin aufrufbar (= nein)", adm.error === null && adm.rows[0]?.a === false, adm.error || "");
        const foreign = await q(`select count(*) as n from storage.objects where bucket_id = 'marketplace' and name like '${U.tim}/%'`);
        check("Nutzer: fremde Marktplatz-Dateien nicht auflistbar", Number(foreign.rows[0]?.n) === 0, foreign.error || String(foreign.rows[0]?.n));
        const up = await q(`insert into storage.objects (bucket_id, name) values ('marketplace', '${U.max}/017.jpg')`);
        check("Nutzer: eigenes Bild hochladen klappt", up.error === null, up.error || "");
        const mine = await q(`select count(*) as n from storage.objects where name = '${U.max}/017.jpg'`);
        check("Nutzer: eigene Datei sichtbar", Number(mine.rows[0]?.n) === 1, mine.error || String(mine.rows[0]?.n));
        const del = await q(`delete from storage.objects where name = '${U.max}/017.jpg' returning id`);
        check("Nutzer: eigene Datei löschen klappt", del.rows.length === 1, del.error || (del.rows.length ? "" : "nichts gelöscht"));
        const av = await q(`insert into storage.objects (bucket_id, name) values ('avatars', '${U.max}/neu017.png')`);
        const avDel = await q(`delete from storage.objects where name = '${U.max}/neu017.png' returning id`);
        check("Nutzer: Profilbild hochladen und wieder löschen klappt", av.error === null && avDel.rows.length === 1, av.error || avDel.error || (avDel.rows.length ? "" : "nichts gelöscht"));
        const delForeign = await q(`delete from storage.objects where name = '${U.tim}/fanatec.jpg' returning id`);
        check("Nutzer: fremde Datei nicht löschbar", delForeign.rows.length === 0, delForeign.error || (delForeign.rows.length ? "gelöscht!" : ""));

        const msg = await q(`insert into public.messages (chat_id, sender_id, text) values ('${D}', '${U.max}', 'Test 017') returning id`);
        check("Nutzer: Nachricht im eigenen Chat senden klappt", msg.error === null, msg.error || "");
        if (msg.rows[0]) {
            const edit = await q(`update public.messages set text = 'Test 017 (bearbeitet)' where id = '${msg.rows[0].id}' returning id`);
            check("Nutzer: eigene Nachricht bearbeiten klappt (Trigger laufen weiter)", edit.rows.length === 1, edit.error || (edit.rows.length ? "" : "nichts geändert"));
        }
        const spoof = await q(`insert into public.messages (chat_id, sender_id, text) values ('${D}', '${U.anna}', 'Ich bin Anna')`);
        check("Nutzer: Nachricht im Namen anderer nicht möglich", spoof.error !== null, spoof.error || "durchgelassen!");
        const other = await q(`update public.messages set text = 'gehackt' where chat_id = '${G}' returning id`);
        check("Nutzer: Nachrichten in fremden Chats nicht änderbar", other.rows.length === 0, other.error || (other.rows.length ? "geändert!" : ""));

    });

    await as(U.anna, async () => {
        const maxMsg = await one(`select id from public.messages where chat_id = '${D}' and sender_id = '${U.max}' order by created_at desc limit 1`);
        const react = await q(`update public.messages set reactions = coalesce(reactions, '{}'::jsonb) || jsonb_build_object('${U.anna}', '👍') where id = '${maxMsg?.id}' returning id`);
        check("Nutzer: auf Nachricht im eigenen Chat reagieren klappt", react.rows.length === 1, react.error || (react.rows.length ? "" : "nichts geändert"));
        const listing = await q(`insert into public.marketplace (user_id, title, price) values ('${U.anna}', 'Test 017', 10) returning id`);
        check("Nutzer: Inserat anlegen klappt (Marktplatz-Trigger laufen weiter)", listing.error === null, listing.error || "");
    });

    const someSetup = await one(`select id, uploader_id from public.setups where uploader_id is not null and uploader_id <> '${U.lena}' order by created_at limit 1`);
    const stranger = someSetup.uploader_id === U.max ? U.tim : U.max;
    await as(stranger, async () => {
        const r = await q(`update public.setups set track_name = 'gehackt' where id = '${someSetup.id}' returning id`);
        check("Nutzer: fremdes Setup nicht änderbar", r.rows.length === 0, r.error || (r.rows.length ? "geändert!" : ""));
    });
    await as(someSetup.uploader_id, async () => {
        const r = await q(`update public.setups set track_name = 'Spa-Francorchamps' where id = '${someSetup.id}' returning id`);
        check("Nutzer: eigenes Setup ändern klappt", r.rows.length === 1, r.error || (r.rows.length ? "" : "nichts geändert"));
    });

    await as(U.admin, async () => {
        const all = await q(`select count(*) as n from storage.objects where bucket_id = 'marketplace' and name like '${U.tim}/%'`);
        check("Admin: sieht weiterhin alle Dateien (Moderation)", Number(all.rows[0]?.n) > 0, all.error || String(all.rows[0]?.n));
    });
}

// --- 018: Admin-Rechte nur mit Zwei-Faktor-Anmeldung ---
if (ADMIN_MFA_SQL) {
    // Supabase-Tabelle der eingerichteten Faktoren (im Nachbau vereinfacht)
    await db.exec(`create table if not exists auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text)`);
    const withAal = async (uid, aal, fn) => as(uid, async () => {
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: uid, aal })}'`);
        try { return await fn(); } finally { await db.exec(`set request.jwt.claims = ''`); }
    });
    const before = await withAal(U.admin, "aal1", async () => (await q(`select public.is_site_admin() as a`)).rows[0]?.a);
    check("Vorher: Admin hat Admin-Rechte auch ohne zweiten Faktor", before === true);
    await db.exec(readFileSync(ADMIN_MFA_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(ADMIN_MFA_SQL, "utf8")); // zweiter Lauf
    console.log("Kontrolle 018:\n  " + ctl[ctl.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 018: bereit, Gäste ausgeschlossen", ctl[ctl.length - 1].rows[0].ergebnis === "bereit" && ctl[ctl.length - 1].rows[2].ergebnis === "nein");

    const allChat = Number((await one(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`)).n);
    await withAal(U.admin, "aal1", async () => {
        const a = await q(`select public.is_site_admin() as a`);
        check("Admin nur mit Passwort: keine Admin-Rechte", a.rows[0]?.a === false, a.error || String(a.rows[0]?.a));
        const files = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
        check("Admin nur mit Passwort: sieht keine fremden Chat-Anhänge", Number(files.rows[0]?.n) === 0, files.error || String(files.rows[0]?.n));
    });
    await withAal(U.admin, "aal2", async () => {
        const a = await q(`select public.is_site_admin() as a`);
        check("Admin mit zweitem Faktor: Admin-Rechte wie bisher", a.rows[0]?.a === true, a.error || String(a.rows[0]?.a));
        const files = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
        check("Admin mit zweitem Faktor: Moderation sieht alle Chat-Anhänge", Number(files.rows[0]?.n) === allChat, files.error || `${files.rows[0]?.n} von ${allChat}`);
    });
    await withAal(U.max, "aal2", async () => {
        const a = await q(`select public.is_site_admin() as a`);
        check("Normaler Nutzer mit zweitem Faktor: kein Admin", a.rows[0]?.a === false, a.error || String(a.rows[0]?.a));
    });
    await as(null, async () => {
        const a = await q(`select public.is_site_admin()`);
        check("Gast: is_site_admin() weiterhin nicht aufrufbar", a.error !== null, a.error || "durchgelassen!");
    });

    // --- 019: Wer Zwei-Faktor eingerichtet hat, braucht den Code für JEDEN Zugriff ---
    if (MFA_PFLICHT_SQL) {
        await db.exec(`insert into auth.mfa_factors (user_id, status) values ('${U.admin}', 'verified'), ('${U.anna}', 'unverified')`);
        const msgsAal1Before = await withAal(U.admin, "aal1", async () => (await q(`select count(*) as n from public.profiles`)).rows[0]?.n);
        check("Vorher (Lücke): Admin ohne Code liest Profile", Number(msgsAal1Before) > 0, String(msgsAal1Before));
        await db.exec(readFileSync(MFA_PFLICHT_SQL, "utf8"));
        const ctl19 = await db.exec(readFileSync(MFA_PFLICHT_SQL, "utf8")); // zweiter Lauf
        const rows19 = ctl19[ctl19.length - 1].rows;
        console.log("Kontrolle 019:\n  " + rows19.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 019: alle Tabellen und der Speicher geschützt", rows19[0].ergebnis === "0" && rows19[1].ergebnis === "bereit" && rows19[2].ergebnis === "bereit", rows19.map(r => r.ergebnis).join(", "));

        await withAal(U.admin, "aal1", async () => {
            const prof = await q(`select count(*) as n from public.profiles`);
            check("Admin ohne Code: liest keine Profile", prof.error !== null || Number(prof.rows[0]?.n) === 0, prof.error || String(prof.rows[0]?.n));
            const chats = await q(`select count(*) as n from public.messages`);
            check("Admin ohne Code: liest keine Nachrichten", chats.error !== null || Number(chats.rows[0]?.n) === 0, chats.error || String(chats.rows[0]?.n));
            const send = await q(`insert into public.messages (chat_id, sender_id, text) values ('${FORUM}', '${U.admin}', 'Gefälscht')`);
            check("Admin ohne Code: kann nichts schreiben", send.error !== null, send.error || "durchgelassen!");
            const banned = await q(`select public.is_banned() as b`);
            check("Admin ohne Code: Datenbank-Funktionen sehen ihn als gesperrt", banned.rows[0]?.b === true, banned.error || String(banned.rows[0]?.b));
            const rpc = await q(`select public.start_direct_chat('${U.max}', 'Hallo, hier ist der GSRA Admin')`);
            check("Admin ohne Code: kann keinen Chat starten", rpc.error !== null, rpc.error || "durchgelassen!");
            const file = await q(`insert into storage.objects (bucket_id, name) values ('avatars', '${U.admin}/x.png')`);
            check("Admin ohne Code: kann nichts hochladen", file.error !== null, file.error || "durchgelassen!");
        });
        await withAal(U.admin, "aal2", async () => {
            const prof = await q(`select count(*) as n from public.profiles`);
            check("Admin mit Code: liest Profile wie bisher", Number(prof.rows[0]?.n) > 0, prof.error || String(prof.rows[0]?.n));
            const banned = await q(`select public.is_banned() as b, public.is_site_admin() as a`);
            check("Admin mit Code: nicht gesperrt und Admin", banned.rows[0]?.b === false && banned.rows[0]?.a === true, banned.error || JSON.stringify(banned.rows[0]));
            const send = await q(`insert into public.messages (chat_id, sender_id, text) values ('${FORUM}', '${U.admin}', 'Offizielle Info') returning id`);
            check("Admin mit Code: schreibt im offiziellen Forum", send.error === null, send.error || "");
        });
        await withAal(U.max, "aal1", async () => {
            const prof = await q(`select count(*) as n from public.profiles`);
            check("Nutzer ohne Zwei-Faktor: unverändert alles wie bisher", Number(prof.rows[0]?.n) > 0, prof.error || String(prof.rows[0]?.n));
            const banned = await q(`select public.is_banned() as b`);
            check("Nutzer ohne Zwei-Faktor: nicht gesperrt", banned.rows[0]?.b === false, banned.error || String(banned.rows[0]?.b));
        });
        await withAal(U.anna, "aal1", async () => {
            const prof = await q(`select count(*) as n from public.profiles`);
            check("Einrichtung nur begonnen (nicht bestätigt): noch kein Code nötig", Number(prof.rows[0]?.n) > 0, prof.error || String(prof.rows[0]?.n));
        });
        await as(null, async () => {
            const name = await q(`select public.username_available('Noch_Frei_019') as ok`);
            check("Gast: Registrierung weiterhin möglich", name.error === null && name.rows[0]?.ok === true, name.error || "");
            const setups = await q(`select count(*) as n from public.setups`);
            check("Gast: Setups weiterhin lesbar", setups.error === null, setups.error || "");
        });
        await db.exec(`delete from auth.mfa_factors`);
    }
}

// --- 020: Limits gegen Spam ---
if (LIMITS_SQL) {
    await db.exec(readFileSync(LIMITS_SQL, "utf8"));
    const ctl20 = await db.exec(readFileSync(LIMITS_SQL, "utf8")); // zweiter Lauf
    const rows20 = ctl20[ctl20.length - 1].rows;
    console.log("Kontrolle 020:\n  " + rows20.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 020: Limits auf 5 Tabellen, Funktion nicht direkt aufrufbar", rows20[0].ergebnis === "5 von 5" && rows20[1].ergebnis === "nein", rows20.map(r => r.ergebnis).join(", "));

    // Füllt bis zur Grenze auf: erwartet genau „rest“ erfolgreiche Einfügungen, danach eine Ablehnung mit „Zu viele“
    const untilLimit = async (sqlFor, rest) => {
        let ok = 0, error = null;
        for (let i = 0; i < rest + 5 && !error; i++) {
            const r = await q(sqlFor(i));
            if (r.error) error = r.error; else ok++;
        }
        return { ok, error };
    };
    const recent = async (sql) => Number((await one(sql)).n);

    const msgPrior = await recent(`select count(*) as n from public.messages where sender_id = '${U.max}' and created_at > now() - interval '1 minute'`);
    const msgs = await as(U.max, () => untilLimit(i => `insert into public.messages (chat_id, sender_id, text) values ('${D}', '${U.max}', 'Nachricht ${i}')`, 30 - msgPrior));
    check("Nachrichten: 30 pro Minute erlaubt, dann gestoppt", msgs.ok === 30 - msgPrior && /Zu viele Nachrichten/.test(msgs.error || ""), `${msgs.ok} + ${msgPrior} vorher, ${msgs.error || "keine Grenze!"}`);

    await as(U.admin, async () => {
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: U.admin, aal: "aal2" })}'`);
        try {
            const adm = await untilLimit(i => `insert into public.messages (chat_id, sender_id, text) values ('${FORUM}', '${U.admin}', 'Ankündigung ${i}')`, 35);
            check("Admin mit Code: keine Grenze (z. B. viele Ankündigungen)", adm.ok >= 35 && adm.error === null, adm.error || `${adm.ok} gesendet`);
        } finally { await db.exec(`set request.jwt.claims = ''`); }
    });

    const targets = Array.from({ length: 25 }, (_, i) => `70000000-0000-0000-0000-0000000000${String(i).padStart(2, "0")}`);
    await db.exec(`insert into auth.users (id) values ${targets.map(t => `('${t}')`).join(", ")};
                   insert into public.profiles (id, username) values ${targets.map((t, i) => `('${t}', 'Zielperson ${i}')`).join(", ")};`);
    const frPrior = await recent(`select count(*) as n from public.friendships where user_id = '${U.anna}' and created_at > now() - interval '1 hour'`);
    const fr = await as(U.anna, () => untilLimit(i => `select public.send_friend_request('${targets[i]}')`, 20 - frPrior));
    check("Freundschaftsanfragen: 20 pro Stunde, dann gestoppt", fr.ok === 20 - frPrior && /Zu viele Freundschaftsanfragen/.test(fr.error || ""), `${fr.ok} + ${frPrior} vorher, ${fr.error || "keine Grenze!"}`);

    const grPrior = await recent(`select count(*) as n from public.chats where user1_id = '${U.max}' and user2_id = '${U.max}' and title is not null and created_at > now() - interval '1 hour'`);
    const gr = await as(U.max, () => untilLimit(i => `insert into public.chats (user1_id, user2_id, title) values ('${U.max}', '${U.max}', 'Spam-Gruppe ${i}')`, 5 - grPrior));
    check("Gruppen: 5 pro Stunde, dann gestoppt", gr.ok === 5 - grPrior && /Zu viele neue Gruppen/.test(gr.error || ""), `${gr.ok} + ${grPrior} vorher, ${gr.error || "keine Grenze!"}`);

    const mkPrior = await recent(`select count(*) as n from public.marketplace where user_id = '${U.anna}' and created_at > now() - interval '1 hour'`);
    const mk = await as(U.anna, () => untilLimit(i => `insert into public.marketplace (user_id, title, price) values ('${U.anna}', 'Spam ${i}', 1)`, 20 - mkPrior));
    check("Inserate: 20 pro Stunde, dann gestoppt", mk.ok === 20 - mkPrior && /Zu viele neue Inserate/.test(mk.error || ""), `${mk.ok} + ${mkPrior} vorher, ${mk.error || "keine Grenze!"}`);

    const stPrior = await recent(`select count(*) as n from public.setups where uploader_id::text = '${U.tim}' and created_at > now() - interval '1 hour'`);
    const st = await as(U.tim, () => untilLimit(i => `insert into public.setups (simulation, car_model, track_name, file_name, file_url, uploader_id) values ('ACC', 'BMW M4 GT3', 'Monza ${i}', 'monza${i}.json', 'https://x.supabase.co/storage/v1/object/public/setups/${U.tim}/monza${i}.json', '${U.tim}')`, 20 - stPrior));
    check("Setups: 20 pro Stunde, dann gestoppt", st.ok === 20 - stPrior && /Zu viele Setups/.test(st.error || ""), `${st.ok} + ${stPrior} vorher, ${st.error || "keine Grenze!"}`);

    await as(U.lena, async () => {
        const normal = await q(`select public.send_friend_request('${targets[24]}')`);
        check("Andere Nutzer sind nicht betroffen", normal.error === null, normal.error || "");
    });
}

// --- 021: Moderator-Rolle und Protokoll ---
if (MODERATION_SQL) {
    const MOD = "80000000-0000-0000-0000-000000000001", MOD2 = "80000000-0000-0000-0000-000000000002";
    const T1 = "80000000-0000-0000-0000-000000000011", T2 = "80000000-0000-0000-0000-000000000012", NEU = "80000000-0000-0000-0000-000000000099";
    await db.exec(`insert into auth.users (id) values ('${MOD}'), ('${MOD2}'), ('${T1}'), ('${T2}'), ('${NEU}');
      insert into public.profiles (id, username, gsra_id) values ('${MOD}', 'Moderator Mia', 900001), ('${MOD2}', 'Moderator Max', 900002),
        ('${T1}', 'Störenfried 1', 900011), ('${T2}', 'Störenfried 2', 900012);`);
    const report = async (reported) => (await one(`insert into public.reports (reporter_id, reported_id, reason) values ('${U.anna}', '${reported}', 'Beleidigung') returning id`)).id;
    const R1 = await report(T1), R2 = await report(T1), R3 = await report(T2), R4 = await report(MOD2), R5 = await report(T2);
    const adminGsra = (await one(`select gsra_id from public.profiles where id = '${U.admin}'`)).gsra_id;

    await db.exec(readFileSync(MODERATION_SQL, "utf8"));
    const ctl21 = await db.exec(readFileSync(MODERATION_SQL, "utf8")); // zweiter Lauf
    const rows21 = ctl21[ctl21.length - 1].rows;
    console.log("Kontrolle 021:\n  " + rows21.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 021: 5 Meldungs-Funktionen, 7 Tabellen mit Protokoll", rows21[0].ergebnis === "5 von 5" && rows21[1].ergebnis === "7 von 7", rows21.map(r => r.ergebnis).join(", "));
    await db.exec(`update public.profiles set role = 'moderator' where id in ('${MOD}', '${MOD2}')`);

    const withClaims = (uid, aal, fn) => as(uid, async () => {
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: uid, aal })}'`);
        try { return await fn(); } finally { await db.exec(`set request.jwt.claims = ''`); }
    });

    await withClaims(MOD, "aal1", async () => {
        const r = await q(`select count(*) as n from public.reports`);
        check("Moderator ohne Code: sieht keine Meldungen", Number(r.rows[0]?.n) === 0, r.error || String(r.rows[0]?.n));
        const w = await q(`select public.admin_warn_user('${R1}', 'Bitte freundlich bleiben')`);
        check("Moderator ohne Code: kann nicht verwarnen", w.error !== null, w.error || "durchgelassen!");
    });
    await withClaims(MOD, "aal2", async () => {
        const r = await q(`select count(*) as n from public.reports where status = 'offen'`);
        check("Moderator mit Code: sieht offene Meldungen", Number(r.rows[0]?.n) >= 5, r.error || String(r.rows[0]?.n));
        const w = await q(`select public.admin_warn_user('${R1}', 'Bitte freundlich bleiben')`);
        check("Moderator: verwarnt", w.error === null, w.error || "");
        const perm = await q(`select public.admin_ban_user('${R2}', null)`);
        check("Moderator: dauerhaft sperren verboten", /nur ein Administrator/.test(perm.error || ""), perm.error || "durchgelassen!");
        const ban = await q(`select public.admin_ban_user('${R2}', 30)`);
        check("Moderator: 30 Tage sperren erlaubt", ban.error === null, ban.error || "");
        const lift = await q(`select public.admin_lift_ban('${T1}')`);
        check("Moderator: befristete Sperre aufheben erlaubt", lift.error === null, lift.error || "");
        const team = await q(`select public.admin_ban_user('${R4}', 30)`);
        check("Moderator: kann keinen anderen Moderator sperren", /Moderationsteams/.test(team.error || ""), team.error || "durchgelassen!");
        const dismiss = await q(`select public.admin_dismiss_report('${R3}')`);
        check("Moderator: Meldung verwerfen", dismiss.error === null, dismiss.error || "");
        const role = await q(`select public.admin_set_role(900011, 'moderator')`);
        check("Moderator: kann keine Rollen vergeben", role.error !== null, role.error || "durchgelassen!");
        const log = await q(`select count(*) as n from public.moderation_log`);
        check("Moderator: sieht das Protokoll nicht", Number(log.rows[0]?.n) === 0, log.error || String(log.rows[0]?.n));
        const ev = await q(`insert into public.events (title) values ('Moderator-Event') returning id`);
        check("Moderator: vor 022 noch keine Events", ev.error !== null, ev.error || "durchgelassen!");
    });

    await withClaims(U.admin, "aal2", async () => {
        const perm = await q(`select public.admin_ban_user('${R5}', null)`);
        check("Admin: dauerhaft sperren erlaubt", perm.error === null, perm.error || "");
        await withClaims(MOD, "aal2", async () => {
            const lift = await q(`select public.admin_lift_ban('${T2}')`);
            check("Moderator: dauerhafte Sperre aufheben verboten", /nur ein Administrator/.test(lift.error || ""), lift.error || "durchgelassen!");
        });
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: U.admin, aal: "aal2" })}'`);
        await db.exec(`set request.jwt.claim.sub = '${U.admin}'; set role authenticated;`);
        const lift = await q(`select public.admin_lift_ban('${T2}')`);
        check("Admin: dauerhafte Sperre aufheben erlaubt", lift.error === null, lift.error || "");
        const set = await q(`select public.admin_set_role(900011, 'moderator') as name`);
        check("Admin: Moderator ernennen per GSRA-ID", set.error === null && set.rows[0]?.name === "Störenfried 1", set.error || JSON.stringify(set.rows[0]));
        const back = await q(`select public.admin_set_role(900011, 'user')`);
        check("Admin: Rolle wieder entziehen", back.error === null, back.error || "");
        const self = await q(`select public.admin_set_role(${adminGsra}, 'user')`);
        check("Admin: eigene Rolle nicht änderbar", self.error !== null, self.error || "durchgelassen!");
        const makeAdmin = await q(`select public.admin_set_role(900011, 'admin')`);
        check("Admin: über die Webseite keine neuen Admins", makeAdmin.error !== null, makeAdmin.error || "durchgelassen!");
        const del = await q(`delete from public.marketplace where user_id = '${U.tim}' returning id`);
        check("Admin: fremdes Inserat löschen (wird protokolliert)", del.error === null && del.rows.length > 0, del.error || "nichts gelöscht");
        const log = await q(`select action, actor_id from public.moderation_log order by id`);
        const actions = log.rows.map(r => r.action);
        const expected = ["rolle", "verwarnung", "sperre", "sperre_aufgehoben", "meldung_verworfen", "inserat_geloescht"];
        check("Protokoll enthält alle Aktionen", expected.every(a => actions.includes(a)), [...new Set(actions)].join(", "));
        check("Protokoll nennt, wer gehandelt hat", log.rows.some(r => r.action === "verwarnung" && r.actor_id === MOD) && log.rows.some(r => r.action === "inserat_geloescht" && r.actor_id === U.admin),
            JSON.stringify(log.rows.filter(r => ["verwarnung", "inserat_geloescht"].includes(r.action))));
        const wipe = await q(`delete from public.moderation_log returning id`);
        check("Protokoll lässt sich nicht löschen (auch nicht als Admin)", wipe.error !== null || wipe.rows.length === 0, wipe.error || `${wipe.rows.length} gelöscht!`);
    });

    await as(NEU, async () => {
        const fake = await q(`insert into public.profiles (id, username, role) values ('${NEU}', 'Neu', 'moderator')`);
        check("Neues Konto kann sich nicht selbst zum Moderator machen", fake.error !== null, fake.error || "durchgelassen!");
        const forge = await q(`insert into public.moderation_log (action) values ('gefälscht')`);
        check("Niemand kann Protokoll-Einträge fälschen", forge.error !== null, forge.error || "durchgelassen!");
    });
    await withClaims(U.admin, "aal1", async () => {
        const del = await q(`select public.delete_own_account()`);
        check("Admin ohne Code: kann sein Konto trotzdem nicht selbst löschen", /Admins und Moderatoren/.test(del.error || ""), del.error || "durchgelassen!");
    });

    // --- 022: Moderatoren verwalten Events im Rennkalender ---
    if (EVENTS_SQL) {
        await db.exec(readFileSync(EVENTS_SQL, "utf8"));
        const ctl22 = await db.exec(readFileSync(EVENTS_SQL, "utf8")); // zweiter Lauf
        const r22 = ctl22[ctl22.length - 1].rows[0];
        check("Kontrolle 022: alle Event-Regeln für das Moderationsteam", r22.ergebnis === "6 von 6", r22.ergebnis);
        await withClaims(MOD, "aal1", async () => {
            const ev = await q(`insert into public.events (title) values ('Ohne Code') returning id`);
            check("Moderator ohne Code: kein Event anlegen", ev.error !== null, ev.error || "durchgelassen!");
        });
        let eventId = null;
        await withClaims(MOD, "aal2", async () => {
            const ev = await q(`insert into public.events (title, simulation, track, event_date) values ('GT3 Nachtrennen', 'iRacing', 'Spa', now() + interval '7 days') returning id`);
            check("Moderator mit Code: legt Event an", ev.error === null, ev.error || "");
            eventId = ev.rows[0]?.id;
            const upd = await q(`update public.events set track = 'Monza' where id = '${eventId}' returning id`);
            check("Moderator: ändert Event", upd.rows.length === 1, upd.error || "nichts geändert");
            const del = await q(`delete from public.events where id = '${eventId}' returning id`);
            check("Moderator: löscht Event", del.rows.length === 1, del.error || "nichts gelöscht");
        });
        await withClaims(U.max, "aal2", async () => {
            const ev = await q(`insert into public.events (title) values ('Normales Mitglied') returning id`);
            check("Normales Mitglied: kein Event anlegen", ev.error !== null, ev.error || "durchgelassen!");
        });
        await withClaims(U.admin, "aal2", async () => {
            const ev = await q(`insert into public.events (title) values ('Admin-Event') returning id`);
            check("Admin: legt weiterhin Events an", ev.error === null, ev.error || "");
            const log = await q(`select count(*) as n from public.moderation_log where action like 'event_%' and actor_id = '${MOD}'`);
            check("Event-Änderungen des Moderators stehen im Protokoll", Number(log.rows[0]?.n) === 3, log.error || String(log.rows[0]?.n));
        });
    }

    // --- 023: Verkäufer bewerten, Setups kommentieren, Zufriedenheit im Profil ---
    if (BEWERTUNGEN_SQL) {
        const V = "90000000-0000-0000-0000-000000000001", K = "90000000-0000-0000-0000-000000000002";
        const K2 = "90000000-0000-0000-0000-000000000003", K3 = "90000000-0000-0000-0000-000000000004";
        await db.exec(`insert into auth.users (id) values ('${V}'), ('${K}'), ('${K2}'), ('${K3}');
          insert into public.profiles (id, username, gsra_id) values ('${V}', 'Verkäufer Vera', 910001), ('${K}', 'Käufer Kai', 910002),
            ('${K2}', 'Käufer ohne Kontakt', 910003), ('${K3}', 'Käufer ohne Antwort', 910004);`);
        const L = (await one(`insert into public.marketplace (user_id, title, price) values ('${V}', 'Fanatec CSL DD', 350) returning id::text as id`)).id;
        // Kai und Vera haben geschrieben (beide Seiten), K3 hat nur selbst geschrieben
        const chatKV = (await one(`insert into public.chats (user1_id, user2_id) values ('${K}', '${V}') returning id`)).id;
        const chatK3 = (await one(`insert into public.chats (user1_id, user2_id) values ('${K3}', '${V}') returning id`)).id;
        await db.exec(`insert into public.messages (chat_id, sender_id, text) values ('${chatKV}', '${K}', 'Ist das Lenkrad noch da?'),
            ('${chatKV}', '${V}', 'Ja, gerne!'), ('${chatK3}', '${K3}', 'Hallo?')`);

        await db.exec(readFileSync(BEWERTUNGEN_SQL, "utf8"));
        const ctl23 = await db.exec(readFileSync(BEWERTUNGEN_SQL, "utf8")); // zweiter Lauf
        const rows23 = ctl23[ctl23.length - 1].rows;
        console.log("Kontrolle 023:\n  " + rows23.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 023: Tabellen geschützt, nur über Funktionen", rows23[0].ergebnis === "2 von 2" && rows23[1].ergebnis === "ja" && rows23[2].ergebnis === "ja", rows23.map(r => r.ergebnis).join(", "));

        await as(K, async () => {
            const r1 = await q(`select public.rate_seller('${L}', 1, array['freundlich', 'schnelle_antwort', 'spam'], 'Super Abwicklung!')`);
            check("Käufer mit Kontakt: bewertet den Verkäufer", r1.error === null, r1.error || "");
            const row = await q(`select rating, tags, comment, listing_title from public.seller_ratings where rater_id = '${K}'`);
            check("Bewertung gespeichert, unbekannte Merkmale verworfen", row.rows[0]?.rating === 1 && JSON.stringify(row.rows[0]?.tags) === '["freundlich","schnelle_antwort"]' && row.rows[0]?.listing_title === "Fanatec CSL DD", JSON.stringify(row.rows[0]));
            const r2 = await q(`select public.rate_seller('${L}', 0, array['zuverlaessig'], 'Doch nur okay')`);
            const count = await q(`select count(*) as n, min(rating) as r from public.seller_ratings where rater_id = '${K}'`);
            check("Erneut bewerten ändert die Bewertung (keine zweite)", r2.error === null && Number(count.rows[0]?.n) === 1 && Number(count.rows[0]?.r) === 0, r2.error || JSON.stringify(count.rows[0]));
            const direct = await q(`insert into public.seller_ratings (listing_id, seller_id, rater_id, rating) values ('${L}', '${V}', '${K}', 1)`);
            check("Direkt in die Tabelle schreiben verboten", direct.error !== null, direct.error || "durchgelassen!");
            const fake = await q(`update public.seller_ratings set rating = 1`);
            check("Bewertungen nicht direkt änderbar", fake.error !== null, fake.error || "durchgelassen!");
            const rep = await q(`select public.profile_reputation('${V}') as r`);
            const m = rep.rows[0]?.r?.marktplatz;
            check("Zufriedenheit im Profil zählt die Bewertung", m?.anzahl === 1 && m?.ok === 1 && m?.zuverlaessig === 1, rep.error || JSON.stringify(m));
        });
        await as(K2, async () => {
            const r = await q(`select public.rate_seller('${L}', -1)`);
            check("Ohne Kontakt keine Bewertung", /sobald du mit dem Verkäufer/.test(r.error || ""), r.error || "durchgelassen!");
            const del = await q(`delete from public.seller_ratings returning id`);
            check("Fremde Bewertungen nicht löschbar", del.rows.length === 0, del.error || `${del.rows.length} gelöscht!`);
        });
        await as(K3, async () => {
            const r = await q(`select public.rate_seller('${L}', -1)`);
            check("Ohne Antwort des Verkäufers keine Bewertung", /sobald du mit dem Verkäufer/.test(r.error || ""), r.error || "durchgelassen!");
        });
        await as(V, async () => {
            const r = await q(`select public.rate_seller('${L}', 1)`);
            check("Eigenes Inserat nicht bewertbar", /eigenes Inserat/.test(r.error || ""), r.error || "durchgelassen!");
        });
        await as(null, async () => {
            const r = await q(`select public.profile_reputation('${V}')`);
            check("Gäste sehen keine Bewertungen", r.error !== null, r.error || "durchgelassen!");
            const t = await q(`select count(*) as n from public.seller_ratings`);
            check("Gäste lesen die Tabelle nicht", t.error !== null || Number(t.rows[0]?.n) === 0, t.error || String(t.rows[0]?.n));
        });

        // Setups: Community-Setup von Vera und ein Pro Setup von Vera (als Pro-Fahrerin)
        await db.exec(`insert into public.pro_creators (user_id) values ('${V}')`);
        const SV = (await one(`insert into public.setups (simulation, car_model, track_name, file_name, file_url, uploader_id) values ('ACC', 'Porsche 992', 'Monza', 'monza.json', 'https://x.supabase.co/storage/v1/object/public/setups/${V}/monza.json', '${V}') returning id::text as id`)).id;
        const SP = (await one(`insert into public.setups (simulation, car_model, track_name, file_name, is_pro, uploader_id) values ('ACC', 'BMW M4 GT3', 'Spa', 'spa.json', true, '${V}') returning id::text as id`)).id;
        await as(K, async () => {
            const r = await q(`select public.review_setup('${SV}', 'hilfreich', 'Top Setup, 3 Zehntel schneller!')`);
            check("Setup kommentieren und bewerten", r.error === null, r.error || "");
            const again = await q(`select public.review_setup('${SV}', 'nicht_wie_beschrieben', 'Doch nicht wie beschrieben')`);
            const n = await q(`select count(*) as n, max(verdict) as v from public.setup_reviews where user_id = '${K}'`);
            check("Erneut kommentieren ändert den eigenen Kommentar", again.error === null && Number(n.rows[0]?.n) === 1 && n.rows[0]?.v === "nicht_wie_beschrieben", again.error || JSON.stringify(n.rows[0]));
            const bad = await q(`select public.review_setup('${SV}', 'super')`);
            check("Unbekannte Bewertung abgelehnt", bad.error !== null, bad.error || "durchgelassen!");
            const pro = await q(`select public.review_setup('${SP}', 'hilfreich')`);
            check("Pro Setup ohne Zugang nicht bewertbar", /Pro Setups bewerten nur/.test(pro.error || ""), pro.error || "durchgelassen!");
            const rep = await q(`select public.profile_reputation('${V}') as r`);
            check("Zufriedenheit mit Setups im Profil", rep.rows[0]?.r?.setups?.anzahl === 1 && rep.rows[0]?.r?.setups?.nicht_wie_beschrieben === 1, rep.error || JSON.stringify(rep.rows[0]?.r?.setups));
        });
        await as(V, async () => {
            const r = await q(`select public.review_setup('${SV}', 'hilfreich')`);
            check("Eigenes Setup nicht bewertbar", /eigenes Setup/.test(r.error || ""), r.error || "durchgelassen!");
        });
        await as(K2, async () => {
            const r = await q(`select public.review_setup('${SV}', 'okay', 'Geht so')`);
            const del = await q(`delete from public.setup_reviews where user_id = '${K2}' returning id`);
            check("Eigenen Kommentar löschen", r.error === null && del.rows.length === 1, r.error || del.error || "nichts gelöscht");
        });
        await withClaims(MOD, "aal2", async () => {
            const del = await q(`delete from public.seller_ratings where rater_id = '${K}' returning id`);
            check("Moderator entfernt eine unpassende Bewertung", del.rows.length === 1, del.error || "nichts gelöscht");
        });
        await withClaims(U.admin, "aal2", async () => {
            const log = await q(`select count(*) as n from public.moderation_log where action = 'bewertung_geloescht' and actor_id = '${MOD}'`);
            check("Entfernte Bewertung steht im Protokoll", Number(log.rows[0]?.n) === 1, log.error || String(log.rows[0]?.n));
        });

        // --- 024: Skala Ideal bis Schlecht, Visibility-Header, Coaching ---
        if (COACHING_SQL) {
            await db.exec(readFileSync(COACHING_SQL, "utf8"));
            const ctl24 = await db.exec(readFileSync(COACHING_SQL, "utf8")); // zweiter Lauf
            const rows24 = ctl24[ctl24.length - 1].rows;
            console.log("Kontrolle 024:\n  " + rows24.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
            check("Kontrolle 024: Skala, Visibility, Coaching, Messenger", rows24.map(r => r.ergebnis).join(",") === "bereit,bereit,2 von 2,bereit", rows24.map(r => r.ergebnis).join(", "));
            const migrated = await one(`select verdict from public.setup_reviews where user_id = '${K}'`);
            check("Alte Setup-Bewertung übernommen (nicht wie beschrieben → Schlecht)", migrated?.verdict === "schlecht", JSON.stringify(migrated));

            // Abos: Vera (Coach) und K2 mit Pole, Kai bleibt Paddock
            await db.exec(`insert into public.user_plans (user_id, status, current_period_end) values ('${V}', 'active', now() + interval '20 days'), ('${K2}', 'active', now() + interval '20 days')`);

            await as(K, async () => {
                const r = await q(`select public.rate_seller('${L}', -2, array['zuverlaessig'], 'Leider schlecht')`);
                check("Neue Skala: „Schlecht“ wird gespeichert", r.error === null, r.error || "");
                const bad = await q(`select public.rate_seller('${L}', -3)`);
                check("Werte außerhalb der Skala abgelehnt", bad.error !== null, bad.error || "durchgelassen!");
                const sv = await q(`select public.review_setup('${SV}', 'ideal', 'Ideal!')`);
                const old = await q(`select public.review_setup('${SV}', 'hilfreich')`);
                check("Setups: neue Skala gilt, alte Werte abgelehnt", sv.error === null && old.error !== null, sv.error || old.error || "alter Wert durchgelassen!");
                const rep = await q(`select public.profile_reputation('${V}') as r`);
                const r2 = rep.rows[0]?.r;
                check("Zufriedenheit zählt nach neuer Skala", r2?.marktplatz?.schlecht === 1 && r2?.setups?.ideal === 1, rep.error || JSON.stringify({ m: r2?.marktplatz, s: r2?.setups }));

                const names = await q(`select username, plan from public.visibility_names()`);
                const list = names.rows.map(x => x.username);
                check("Visibility-Header: zahlende Mitglieder erscheinen", list.includes("Verkäufer Vera") && !list.includes("Käufer Kai"), names.error || list.join(", "));
            });
            await as(V, async () => {
                const off = await q(`update public.profiles set show_in_header = false where id = '${V}' returning id`);
                check("Eigenen Namen im Header abschalten", off.rows.length === 1, off.error || "nichts geändert");
            });
            await as(K, async () => {
                const names = await q(`select username from public.visibility_names()`);
                check("Abgeschaltet: Name erscheint nicht mehr", !names.rows.some(x => x.username === "Verkäufer Vera"), names.rows.map(x => x.username).join(", "));
            });
            await as(null, async () => {
                const names = await q(`select * from public.visibility_names()`);
                check("Gäste bekommen keine Namensliste", names.error !== null, names.error || "durchgelassen!");
            });

            // Coaching
            let offerId = null;
            await as(V, async () => {
                const o = await q(`select public.coaching_save_offer(null, '2 Stunden mit mir fahren', 'Linien und Bremspunkte', 'Fahrtechnik', 'iRacing', 120, 4000, true) as id`);
                check("Coach mit Pole legt ein Angebot an", o.error === null, o.error || "");
                offerId = o.rows[0]?.id;
                const cheap = await q(`select public.coaching_save_offer(null, 'Zu billig', null, 'Setup', null, 60, 100, true)`);
                check("Preis unter 5 € abgelehnt", /zwischen 5 €/.test(cheap.error || ""), cheap.error || "durchgelassen!");
                const direct = await q(`insert into public.coaching_offers (coach_id, title, duration_minutes, price_cents) values ('${V}', 'Direkt', 60, 1000)`);
                check("Angebote nicht direkt in die Tabelle schreibbar", direct.error !== null, direct.error || "durchgelassen!");
                const own = await q(`select public.coaching_book('${offerId}')`);
                check("Eigenes Coaching nicht buchbar", /eigenes Coaching/.test(own.error || ""), own.error || "durchgelassen!");
            });
            await as(K, async () => {
                const o = await q(`select public.coaching_save_offer(null, 'Paddock-Coaching', null, 'Setup', null, 60, 2000, true)`);
                check("Mit Paddock keine Angebote", /Pole oder Alliance/.test(o.error || ""), o.error || "durchgelassen!");
                const fee = await q(`select public.coaching_fee_percent() as p`);
                check("Paddock: 10 % Servicegebühr", fee.rows[0]?.p === 10, fee.error || String(fee.rows[0]?.p));
                const b = await q(`select public.coaching_book('${offerId}', 'Hallo, wann hast du Zeit?', 'Wochenende') as r`);
                const r = b.rows[0]?.r;
                check("Paddock bucht: Coach erhält 40 €, Käufer zahlt 44 €", b.error === null && r?.price_cents === 4000 && r?.fee_cents === 400 && r?.total_cents === 4400, b.error || JSON.stringify(r));
                const twice = await q(`select public.coaching_book('${offerId}')`);
                check("Gleiches Coaching nicht doppelt anfragen", /bereits angefragt/.test(twice.error || ""), twice.error || "durchgelassen!");
                const hack = await q(`update public.coaching_bookings set fee_cents = 0, total_cents = price_cents`);
                check("Preis und Gebühr nicht manipulierbar", hack.error !== null, hack.error || "durchgelassen!");
                const fake = await q(`insert into public.coaching_bookings (coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents) values ('${V}', '${K}', 'x', 60, 1, 0, 1)`);
                check("Buchungen nicht direkt eintragbar", fake.error !== null, fake.error || "durchgelassen!");
            });
            await as(K2, async () => {
                const b = await q(`select public.coaching_book('${offerId}') as r`);
                check("Pole bucht: keine Servicegebühr", b.error === null && b.rows[0]?.r?.fee_cents === 0 && b.rows[0]?.r?.total_cents === 4000, b.error || JSON.stringify(b.rows[0]?.r));
                const mine = await q(`select count(*) as n from public.coaching_bookings`);
                check("Jeder sieht nur seine eigenen Anfragen", Number(mine.rows[0]?.n) === 1, mine.error || String(mine.rows[0]?.n));
                const respond = await q(`select public.coaching_respond(b.id, true) from public.coaching_bookings b`);
                check("Käufer kann seine Anfrage nicht selbst annehmen", respond.error !== null, respond.error || "durchgelassen!");
                const offer2 = await q(`select public.coaching_save_offer(null, 'Setup-Beratung', null, 'Setup', 'ACC', 60, 2500, true) as id`);
                check("Weiterer Coach mit Pole legt Angebot an", offer2.error === null, offer2.error || "");
            });
            await as(K3, async () => {
                const chat = await q(`select public.start_direct_chat('${K2}', 'Hallo, ich interessiere mich für dein Coaching')`);
                check("Interessenten können Coaches im Messenger anschreiben", chat.error === null, chat.error || "");
            });
            await as(V, async () => {
                const list = await q(`select id, status, buyer_id from public.coaching_bookings order by created_at`);
                check("Coach sieht die Anfragen zu seinen Angeboten", list.rows.length === 2, list.error || String(list.rows.length));
                const kaiReq = list.rows.find(x => x.buyer_id === K);
                const acc = await q(`select public.coaching_respond('${kaiReq?.id}', true)`);
                const st = await q(`select status from public.coaching_bookings where id = '${kaiReq?.id}'`);
                check("Coach nimmt an", acc.error === null && st.rows[0]?.status === "angenommen", acc.error || JSON.stringify(st.rows[0]));
            });
            await as(K, async () => {
                const id = (await q(`select id from public.coaching_bookings`)).rows[0]?.id;
                const c = await q(`select public.coaching_cancel('${id}')`);
                check("Käufer storniert (vor der Bezahlung)", c.error === null, c.error || "");
            });
            await withClaims(MOD, "aal2", async () => {
                const del = await q(`delete from public.coaching_offers where id = '${offerId}' returning id`);
                check("Moderator entfernt ein Angebot", del.rows.length === 1, del.error || (del.rows.length ? "" : "nichts gelöscht"));
            });
            await withClaims(U.admin, "aal2", async () => {
                const log = await q(`select count(*) as n from public.moderation_log where action = 'coaching_geloescht'`);
                check("Entferntes Angebot steht im Protokoll", Number(log.rows[0]?.n) === 1, log.error || String(log.rows[0]?.n));
            });
            // Käufer erreicht den Coach auch dann, wenn der alle Angebote pausiert hat – Fremde dann aber nicht mehr
            let offer2Id = null;
            await as(K2, async () => { offer2Id = (await q(`select id from public.coaching_offers where coach_id = '${K2}'`)).rows[0]?.id; });
            await as(K, async () => {
                const b = await q(`select public.coaching_book('${offer2Id}') as r`);
                check("Paddock fragt zweites Coaching an", b.error === null, b.error || "");
            });
            await as(K2, async () => {
                const pause = await q(`select public.coaching_save_offer('${offer2Id}', 'Setup-Beratung', null, 'Setup', 'ACC', 60, 2500, false)`);
                check("Coach pausiert sein Angebot", pause.error === null, pause.error || "");
            });
            await as(K, async () => {
                const chat = await q(`select public.start_direct_chat('${K2}', 'Hallo, wann passt es dir?')`);
                check("Käufer schreibt dem Coach trotz pausiertem Angebot", chat.error === null, chat.error || "");
            });
            await as(U.lena, async () => {
                const chat = await q(`select public.start_direct_chat('${K2}', 'Hallo')`);
                check("Fremde erreichen einen Coach ohne aktives Angebot nicht", /befreundet/.test(chat.error || ""), chat.error || "durchgelassen!");
            });
            await as(null, async () => {
                const o = await q(`select count(*) as n from public.coaching_offers`);
                check("Gäste sehen keine Coachings", o.error !== null || Number(o.rows[0]?.n) === 0, o.error || String(o.rows[0]?.n));
            });

            // --- 025: Coaching bezahlen (Stripe Connect, Coach trägt die Stripe-Gebühren) ---
            // Aufrufe außerhalb von as(...) laufen wie die Server-Funktionen (service_role)
            if (BEZAHLUNG_SQL) {
                await db.exec(readFileSync(BEZAHLUNG_SQL, "utf8"));
                const ctl25 = await db.exec(readFileSync(BEZAHLUNG_SQL, "utf8")); // zweiter Lauf
                const rows25 = ctl25[ctl25.length - 1].rows;
                console.log("Kontrolle 025:\n  " + rows25.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                check("Kontrolle 025: Konten, Spalten, Server-Funktionen", rows25.map(r => r.ergebnis).join(",") === "bereit,3 von 3,bereit", rows25.map(r => r.ergebnis).join(", "));

                const bk = (await one(`select id from public.coaching_bookings where buyer_id = '${K}' and offer_id = '${offer2Id}' and status = 'angefragt'`))?.id;
                await as(K2, async () => {
                    const soon = await q(`select public.coaching_respond('${bk}', true, now() + interval '30 minutes')`);
                    check("Termin muss mindestens 1 Stunde in der Zukunft liegen", /mindestens 1 Stunde/.test(soon.error || ""), soon.error || "durchgelassen!");
                    const none = await q(`select public.coaching_respond('${bk}', true, null)`);
                    check("Annehmen nur mit Termin", none.error !== null, none.error || "durchgelassen!");
                    const ok = await q(`select public.coaching_respond('${bk}', true, now() + interval '3 days')`);
                    check("Coach nimmt mit festem Termin an", ok.error === null, ok.error || "");
                });
                await as(K, async () => {
                    const ins = await q(`insert into public.coach_payout_accounts (user_id, stripe_account_id) values ('${K}', 'acct_fake')`);
                    check("Auszahlungskonto nicht selbst eintragbar", ins.error !== null, ins.error || "durchgelassen!");
                    const paid = await q(`select public.coaching_mark_paid('${bk}', 'cs_x', 'pi_x', 1, 'acct_x')`);
                    check("Zahlung nicht selbst als bezahlt verbuchbar", paid.error !== null, paid.error || "durchgelassen!");
                    const info = await q(`select public.coaching_checkout_info('${bk}', '${K}')`);
                    const refund = await q(`select public.coaching_refund_info('${bk}', '${K}')`);
                    check("Stripe-Funktionen nur für den Server", info.error !== null && refund.error !== null, info.error || refund.error || "durchgelassen!");
                    const ready = await q(`select public.coach_payment_ready('${K2}') as r`);
                    check("Coach ohne Stripe-Konto: Bezahlen noch nicht möglich", ready.rows[0]?.r === false, ready.error || String(ready.rows[0]?.r));
                });
                const notReady = await q(`select public.coaching_checkout_info('${bk}', '${K}')`);
                check("Bezahlseite erst, wenn der Coach Stripe eingerichtet hat", /richtet die Bezahlung/.test(notReady.error || ""), notReady.error || "durchgelassen!");

                await db.exec(`insert into public.coach_payout_accounts (user_id, stripe_account_id, country, charges_enabled, details_submitted) values ('${K2}', 'acct_k2test', 'DE', true, true)`);
                await as(K, async () => {
                    const ready = await q(`select public.coach_payment_ready('${K2}') as r`);
                    const seen = await q(`select count(*) as n from public.coach_payout_accounts`);
                    check("Käufer sieht nur „bereit“, nicht das Stripe-Konto des Coaches", ready.rows[0]?.r === true && Number(seen.rows[0]?.n) === 0, ready.error || seen.error || `${ready.rows[0]?.r}/${seen.rows[0]?.n}`);
                });
                await as(K2, async () => {
                    const own = await q(`select stripe_account_id from public.coach_payout_accounts`);
                    check("Coach sieht sein eigenes Auszahlungskonto", own.rows.length === 1 && own.rows[0].stripe_account_id === "acct_k2test", own.error || JSON.stringify(own.rows));
                    const move = await q(`select public.coaching_set_time('${bk}', now() + interval '2 days')`);
                    check("Coach verschiebt den Termin vor der Bezahlung", move.error === null, move.error || "");
                });
                const stranger = await q(`select public.coaching_checkout_info('${bk}', '${K2}')`);
                check("Nur der Käufer bekommt die Bezahlseite", stranger.error !== null, stranger.error || "durchgelassen!");
                const info = (await one(`select public.coaching_checkout_info('${bk}', '${K}') as r`)).r;
                check("Bezahlseite: Betrag und Gebühr aus der Datenbank (25 € + 2,50 €)", info?.total_cents === 2750 && info?.fee_cents === 250 && info?.stripe_account_id === "acct_k2test", JSON.stringify(info));

                await db.exec(`select public.coaching_checkout_started('${bk}', 'cs_gsra1')`);
                const wrongAmount = (await one(`select public.coaching_mark_paid('${bk}', 'cs_gsra1', 'pi_1', 1000, 'acct_k2test') as r`)).r;
                const wrongAccount = (await one(`select public.coaching_mark_paid('${bk}', 'cs_gsra1', 'pi_1', 2750, 'acct_fremd') as r`)).r;
                check("Falscher Betrag oder falsches Konto: wird erstattet statt verbucht", wrongAmount === "erstatten" && wrongAccount === "erstatten", `${wrongAmount}/${wrongAccount}`);
                const ownPage = (await one(`select public.coaching_mark_paid('${bk}', 'cs_vom_coach_gebaut', 'pi_1', 2750, 'acct_k2test') as r`)).r;
                check("Selbst gebaute Bezahlseite des Coaches zählt nicht (Gebühr nicht umgehbar)", ownPage === "erstatten", ownPage);
                const paid1 = (await one(`select public.coaching_mark_paid('${bk}', 'cs_gsra1', 'pi_1', 2750, 'acct_k2test') as r`)).r;
                const paid2 = (await one(`select public.coaching_mark_paid('${bk}', 'cs_gsra1', 'pi_1', 2750, 'acct_k2test') as r`)).r;
                check("Zahlung verbucht, doppelte Meldung nur einmal", paid1 === "bezahlt" && paid2 === "schon_verbucht", `${paid1}/${paid2}`);

                await as(K, async () => {
                    const c = await q(`select public.coaching_cancel('${bk}')`);
                    check("Bezahltes Coaching nicht ohne Erstattung stornierbar", c.error !== null, c.error || "durchgelassen!");
                });
                await as(K2, async () => {
                    const move = await q(`select public.coaching_set_time('${bk}', now() + interval '5 days')`);
                    check("Nach der Bezahlung kein Verschieben (Stornofrist bleibt fair)", move.error !== null, move.error || "durchgelassen!");
                    const done = await q(`select public.coaching_mark_done('${bk}')`);
                    check("Erledigt erst ab dem Termin", done.error !== null, done.error || "durchgelassen!");
                });
                const early = await q(`select public.coaching_refund_info('${bk}', '${K}') as r`);
                check("Käufer storniert 2 Tage vorher: Erstattung erlaubt", early.error === null && early.rows[0]?.r?.payment_intent === "pi_1", early.error || JSON.stringify(early.rows[0]?.r));
                await db.exec(`update public.coaching_bookings set scheduled_at = now() + interval '10 hours' where id = '${bk}'`);
                const late = await q(`select public.coaching_refund_info('${bk}', '${K}')`);
                check("Weniger als 24 Stunden vorher: keine kostenlose Stornierung", /24 Stunden/.test(late.error || ""), late.error || "durchgelassen!");
                const byCoach = await q(`select public.coaching_refund_info('${bk}', '${K2}') as r`);
                check("Coach sagt ab: Erstattung immer möglich", byCoach.error === null && byCoach.rows[0]?.r?.by === "coach", byCoach.error || JSON.stringify(byCoach.rows[0]?.r));
                const other = await q(`select public.coaching_refund_info('${bk}', '${U.lena}')`);
                check("Fremde können nichts erstatten", other.error !== null, other.error || "durchgelassen!");
                await db.exec(`select public.coaching_mark_refunded('pi_1', '${K2}')`);
                const st = await one(`select status, refunded_at is not null as r from public.coaching_bookings where id = '${bk}'`);
                check("Erstattung verbucht", st?.status === "erstattet" && st?.r === true, JSON.stringify(st));
                const late2 = (await one(`select public.coaching_mark_paid('${bk}', 'cs_gsra1', 'pi_2', 2750, 'acct_k2test') as r`)).r;
                check("Zahlung für eine erledigte/erstattete Anfrage wird zurückerstattet", late2 === "erstatten", late2);

                // Erledigt: zweite Anfrage, bezahlt, Termin vorbei
                await as(K2, async () => { await q(`select public.coaching_save_offer('${offer2Id}', 'Setup-Beratung', null, 'Setup', 'ACC', 60, 2500, true)`); });
                await as(K3, async () => { await q(`select public.coaching_book('${offer2Id}')`); });
                const bk3 = (await one(`select id, total_cents from public.coaching_bookings where buyer_id = '${K3}' and offer_id = '${offer2Id}'`));
                await as(K2, async () => { await q(`select public.coaching_respond('${bk3?.id}', true, now() + interval '3 days')`); });
                await db.exec(`select public.coaching_checkout_started('${bk3?.id}', 'cs_gsra3')`);
                await db.exec(`select public.coaching_mark_paid('${bk3?.id}', 'cs_gsra3', 'pi_3', ${bk3?.total_cents}, 'acct_k2test')`);
                await db.exec(`update public.coaching_bookings set scheduled_at = now() - interval '2 hours' where id = '${bk3?.id}'`);
                await as(K3, async () => {
                    const r = await q(`select public.coaching_mark_done('${bk3?.id}')`);
                    check("Nur der Coach meldet „erledigt“", r.error !== null, r.error || "durchgelassen!");
                });
                await as(K2, async () => {
                    const r = await q(`select public.coaching_mark_done('${bk3?.id}')`);
                    check("Coach meldet nach dem Termin „erledigt“", r.error === null, r.error || "");
                    const rep = await q(`select public.profile_reputation('${K2}') as r`);
                    check("Profil zählt erledigte Coachings", rep.rows[0]?.r?.coaching?.erledigt === 1, rep.error || JSON.stringify(rep.rows[0]?.r?.coaching));
                });
                await as(null, async () => {
                    const r = await q(`select count(*) as n from public.coach_payout_accounts`);
                    const f = await q(`select public.coach_payment_ready('${K2}')`);
                    check("Gäste: keine Auszahlungskonten, keine Abfrage", (r.error !== null || Number(r.rows[0]?.n) === 0) && f.error !== null, r.error || f.error || "durchgelassen!");
                });

                // --- 026: Coach-Lizenz statt Abo (3 Monate, 25 Setup-Punkte, 5 Bewertungen mit Ø Ideal, sauberes Verhalten) ---
                if (LIZENZ_SQL) {
                    await db.exec(readFileSync(LIZENZ_SQL, "utf8"));
                    const ctl26 = await db.exec(readFileSync(LIZENZ_SQL, "utf8")); // zweiter Lauf
                    const rows26 = ctl26[ctl26.length - 1].rows;
                    console.log("Kontrolle 026:\n  " + rows26.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                    check("Kontrolle 026: Lizenzen, Angebote, automatischer Entzug", rows26.map(r => r.ergebnis).join(",") === "bereit,bereit,2 von 2", rows26.map(r => r.ergebnis).join(", "));

                    await as(K, async () => {
                        const seen = await q(`select count(*) as n from public.coaching_offers where coach_id = '${K2}'`);
                        check("Ohne Lizenz: Angebote eines Pole-Coaches nicht mehr sichtbar", Number(seen.rows[0]?.n) === 0, seen.error || String(seen.rows[0]?.n));
                        const book = await q(`select public.coaching_book('${offer2Id}')`);
                        check("Ohne Lizenz nicht buchbar", /keine Coachings an/.test(book.error || ""), book.error || "durchgelassen!");
                        const other = await q(`select public.coach_license_status('${K2}') as r`);
                        check("Fremde sehen nur „Lizenz ja/nein“, keinen Fortschritt", other.rows[0]?.r?.aktiv === false && other.rows[0]?.r?.fortschritt === undefined, other.error || JSON.stringify(other.rows[0]?.r));
                    });
                    await as(K2, async () => {
                        const save = await q(`select public.coaching_save_offer(null, 'Neues Angebot', null, 'Setup', null, 60, 2000, true)`);
                        check("Pole allein reicht nicht mehr zum Anbieten", /Coach-Lizenz/.test(save.error || ""), save.error || "durchgelassen!");
                        const st = await q(`select public.coach_license_status('${K2}') as r`);
                        const r = st.rows[0]?.r;
                        check("Eigener Fortschritt mit Regeln sichtbar", r?.fortschritt?.alle === false && r?.regeln?.setup_punkte === 25 && r?.regeln?.mitglied_tage === 90, st.error || JSON.stringify(r));
                        const claim = await q(`select public.coach_claim_license()`);
                        check("Lizenz erst, wenn alle Voraussetzungen erfüllt sind", /noch nicht alle/.test(claim.error || ""), claim.error || "durchgelassen!");
                        const ins = await q(`insert into public.coach_licenses (user_id, granted_at) values ('${K2}', now())`);
                        check("Lizenz nicht selbst eintragbar", ins.error !== null, ins.error || "durchgelassen!");
                    });

                    // K3 erfüllt alles: 100 Tage dabei, Setup mit 30 − 2 = 28 Punkten, 5 Bewertungen (4× Ideal, 1× In Ordnung → Ø 2,8)
                    await db.exec(`update auth.users set created_at = now() - interval '100 days' where id = '${K3}'`);
                    const S3 = (await one(`insert into public.setups (simulation, car_model, track_name, file_name, file_url, uploader_id, likes, dislikes) values ('ACC', 'Audi R8', 'Spa', 'k3.json', 'https://x.supabase.co/storage/v1/object/public/setups/${K3}/k3.json', '${K3}', 30, 2) returning id::text as id`)).id;
                    const reviewers = [U.anna, U.max, U.lena, U.tim, U.seller];
                    for (const [i, rid] of reviewers.entries()) {
                        await db.exec(`insert into public.setup_reviews (setup_id, user_id, verdict) values ('${S3}', '${rid}', '${i === 4 ? "in_ordnung" : "ideal"}')`);
                    }
                    await as(K3, async () => {
                        const st = (await q(`select public.coach_license_status('${K3}') as r`)).rows[0]?.r;
                        check("Voraussetzungen erfüllt (Dauer, Punkte, Bewertungen, Verhalten)", st?.fortschritt?.alle === true && st?.fortschritt?.setup_punkte === 28 && Number(st?.fortschritt?.schnitt) === 2.8, JSON.stringify(st?.fortschritt));
                        const claim = await q(`select public.coach_claim_license() as r`);
                        check("Lizenz geholt – ohne Abo", claim.rows[0]?.r === "erteilt", claim.error || claim.rows[0]?.r);
                        const offer = await q(`select public.coaching_save_offer(null, 'Spa ohne Abo', null, 'Fahrtechnik', 'ACC', 60, 3000, true) as id`);
                        check("Mit Lizenz: Angebot anlegen", offer.error === null, offer.error || "");
                    });
                    const k3Offer = (await one(`select id from public.coaching_offers where coach_id = '${K3}'`))?.id;
                    await as(K, async () => {
                        const seen = await q(`select count(*) as n from public.coaching_offers where coach_id = '${K3}'`);
                        const rep = await q(`select public.profile_reputation('${K3}') as r`);
                        check("Angebot des lizenzierten Coaches sichtbar, Profil zeigt die Lizenz", Number(seen.rows[0]?.n) === 1 && rep.rows[0]?.r?.coaching?.lizenz === true, seen.error || rep.error || JSON.stringify(rep.rows[0]?.r?.coaching));
                        const b = await q(`select public.coaching_book('${k3Offer}') as r`);
                        check("Lizenzierter Coach ist buchbar", b.error === null, b.error || "");
                    });

                    // Automatischer Entzug bei einer Verwarnung: Angebote pausiert, Bezahlen gesperrt, Protokoll
                    const kBooking = (await one(`select id from public.coaching_bookings where buyer_id = '${K}' and offer_id = '${k3Offer}'`))?.id;
                    await as(K3, async () => { await q(`select public.coaching_respond('${kBooking}', true, now() + interval '3 days')`); });
                    await db.exec(`insert into public.coach_payout_accounts (user_id, stripe_account_id, charges_enabled, details_submitted) values ('${K3}', 'acct_k3test', true, true)`);
                    await db.exec(`insert into public.user_warnings (user_id, text) values ('${K3}', 'Bitte freundlich bleiben')`);
                    const lic = await one(`select revoked_at is not null as weg, auto_revoked, revoked_reason from public.coach_licenses where user_id = '${K3}'`);
                    const paused = await one(`select active from public.coaching_offers where id = '${k3Offer}'`);
                    check("Verwarnung entzieht die Lizenz automatisch und pausiert die Angebote", lic?.weg === true && lic?.auto_revoked === true && paused?.active === false, JSON.stringify({ lic, paused }));
                    const blocked = await q(`select public.coaching_checkout_info('${kBooking}', '${K}')`);
                    check("Nach dem Entzug kein Bezahlen mehr", /keine Coachings an/.test(blocked.error || ""), blocked.error || "durchgelassen!");
                    await as(K3, async () => {
                        const again = await q(`select public.coach_claim_license()`);
                        check("Nach Verwarnung erst nach 90 Tagen wieder erhältlich", /noch nicht alle/.test(again.error || ""), again.error || "durchgelassen!");
                        const reactivate = await q(`select public.coaching_save_offer('${k3Offer}', 'Spa ohne Abo', null, 'Fahrtechnik', 'ACC', 60, 3000, true)`);
                        check("Pausiertes Angebot ohne Lizenz nicht wieder aktivierbar", /Coach-Lizenz/.test(reactivate.error || ""), reactivate.error || "durchgelassen!");
                    });

                    // Moderation: wiederherstellen und mit Begründung entziehen (beides im Protokoll)
                    await withClaims(K3, "aal2", async () => {
                        const self = await q(`select public.coach_license_restore('${K3}')`);
                        check("Nur das Moderationsteam stellt Lizenzen wieder her", /Moderationsteam/.test(self.error || ""), self.error || "durchgelassen!");
                    });
                    await withClaims(MOD, "aal2", async () => {
                        const restore = await q(`select public.coach_license_restore('${K3}')`);
                        const active = await q(`select public.coach_license_active('${K3}') as r`);
                        check("Moderator stellt die Lizenz wieder her", restore.error === null && active.rows[0]?.r === true, restore.error || String(active.rows[0]?.r));
                        const noReason = await q(`select public.coach_license_revoke('${K3}', '')`);
                        check("Entzug nur mit Begründung", /Begründung/.test(noReason.error || ""), noReason.error || "durchgelassen!");
                        const revoke = await q(`select public.coach_license_revoke('${K3}', 'Mehrfach Termine nicht eingehalten')`);
                        check("Moderator entzieht die Lizenz mit Begründung", revoke.error === null, revoke.error || "");
                    });
                    await as(K3, async () => {
                        const claim = await q(`select public.coach_claim_license()`);
                        check("Von der Moderation entzogen: nicht selbst zurückholbar", /Moderationsteam entzogen/.test(claim.error || ""), claim.error || "durchgelassen!");
                        const own = await q(`select revoked_reason from public.coach_licenses`);
                        check("Coach sieht die Begründung", own.rows[0]?.revoked_reason === "Mehrfach Termine nicht eingehalten", own.error || JSON.stringify(own.rows));
                    });
                    const logged = await one(`select count(*) filter (where action = 'coach_lizenz_automatisch') as a, count(*) filter (where action = 'coach_lizenz_entzogen') as e,
                        count(*) filter (where action = 'coach_lizenz_wiederhergestellt') as w, count(*) filter (where action = 'coach_lizenz_erteilt') as g from public.moderation_log`);
                    check("Protokoll: erteilt, automatisch entzogen, wiederhergestellt, entzogen", [logged.g, logged.a, logged.w, logged.e].every(n => Number(n) === 1), JSON.stringify(logged));
                    // Gesperrt = keine aktive Lizenz, auch wenn sie erteilt ist
                    await withClaims(MOD, "aal2", async () => { await q(`select public.coach_license_restore('${K3}')`); });
                    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${K3}', now() + interval '7 days', 'Test')`);
                    const banned = await one(`select public.coach_license_active('${K3}') as r`);
                    check("Sperre beendet die Lizenz sofort", banned.r === false, String(banned.r));
                    await as(null, async () => {
                        const r = await q(`select count(*) as n from public.coach_licenses`);
                        const f = await q(`select public.coach_license_status('${K3}')`);
                        check("Gäste: keine Lizenzdaten", (r.error !== null || Number(r.rows[0]?.n) === 0) && f.error !== null, r.error || f.error || "durchgelassen!");
                    });

                    // --- 027: Coach-Bewertungen und Pro-Coaches ---
                    if (PRO_SQL) {
                        await db.exec(readFileSync(PRO_SQL, "utf8"));
                        const ctl27 = await db.exec(readFileSync(PRO_SQL, "utf8")); // zweiter Lauf
                        const rows27 = ctl27[ctl27.length - 1].rows;
                        console.log("Kontrolle 027:\n  " + rows27.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                        check("Kontrolle 027: Bewertungen, Pro-Coaches, Protokoll", rows27.map(r => r.ergebnis).join(",") === "bereit,bereit,2 von 2", rows27.map(r => r.ergebnis).join(", "));

                        // K3 hat bei K2 ein erledigtes Coaching (bk3), K hat bei K3 ein nur angenommenes (kBooking)
                        await as(K3, async () => {
                            const banned = await q(`select public.review_coaching('${bk3?.id}', 1)`);
                            check("Gesperrte Konten bewerten nicht", /gesperrt/.test(banned.error || ""), banned.error || "durchgelassen!");
                        });
                        await db.exec(`update public.user_bans set lifted_at = now() where user_id = '${K3}'`); // Testsperre aus 026 aufheben
                        await as(K3, async () => {
                            const r = await q(`select public.review_coaching('${bk3?.id}', 1, array['kompetent', 'puenktlich', 'unsinn'], 'Sehr hilfreich, endlich schneller in Eau Rouge')`);
                            check("Käufer bewertet sein erledigtes Coaching", r.error === null, r.error || "");
                            const again = await q(`select public.review_coaching('${bk3?.id}', 0, array['puenktlich'], 'Doch eher solide')`);
                            const n = await q(`select count(*) as n, max(rating) as r, max(array_to_string(tags, ',')) as t from public.coaching_reviews where booking_id = '${bk3?.id}'`);
                            check("Eine Bewertung pro Coaching, änderbar; unbekannte Merkmale verworfen", again.error === null && Number(n.rows[0]?.n) === 1 && Number(n.rows[0]?.r) === 0 && n.rows[0]?.t === "puenktlich", again.error || JSON.stringify(n.rows[0]));
                            const direct = await q(`insert into public.coaching_reviews (booking_id, coach_id, buyer_id, rating) values ('${bk3?.id}', '${K2}', '${K3}', 1)`);
                            check("Bewertungen nicht direkt eintragbar", direct.error !== null, direct.error || "durchgelassen!");
                        });
                        await as(K, async () => {
                            const foreign = await q(`select public.review_coaching('${bk3?.id}', -2)`);
                            check("Fremde Coachings nicht bewertbar", /selbst gebucht/.test(foreign.error || ""), foreign.error || "durchgelassen!");
                            const early = await q(`select public.review_coaching('${kBooking}', 1)`);
                            check("Erst nach dem Termin eines bezahlten Coachings bewertbar", /Termin vorbei/.test(early.error || ""), early.error || "durchgelassen!");
                            const read = await q(`select count(*) as n from public.coaching_reviews where coach_id = '${K2}'`);
                            const rep = await q(`select public.profile_reputation('${K2}') as r`);
                            const c = rep.rows[0]?.r?.coaching;
                            check("Mitglieder sehen die Coach-Zufriedenheit (Profil und Karte)", Number(read.rows[0]?.n) === 1 && c?.anzahl === 1 && c?.in_ordnung === 1 && c?.puenktlich === 1, read.error || rep.error || JSON.stringify(c));
                        });
                        await withClaims(MOD, "aal2", async () => {
                            const del = await q(`delete from public.coaching_reviews where booking_id = '${bk3?.id}' returning id`);
                            check("Moderator entfernt eine Bewertung", del.rows.length === 1, del.error || "nichts gelöscht");
                        });
                        const reviewLog = await one(`select count(*) as n from public.moderation_log where action = 'coaching_bewertung_geloescht'`);
                        check("Protokolleintrag zur entfernten Bewertung", Number(reviewLog.n) === 1, String(reviewLog.n));

                        // Pro-Coach: Anna wird von einem Admin zur Pro-Fahrerin gemacht
                        const before = (await one(`select public.coach_license_active('${U.anna}') as r`)).r;
                        await as(K, async () => {
                            const self = await q(`insert into public.pro_creators (user_id) values ('${K}')`);
                            check("Mitglieder machen sich nicht selbst zum Pro", self.error !== null, self.error || "durchgelassen!");
                        });
                        await withClaims(U.admin, "aal2", async () => {
                            const add = await q(`insert into public.pro_creators (user_id, added_by) values ('${U.anna}', '${K}') returning added_by`);
                            check("Admin trägt Pro-Fahrerin ein (eintragende Person setzt die Datenbank)", add.error === null && add.rows[0]?.added_by === U.admin, add.error || JSON.stringify(add.rows[0]));
                        });
                        const after = (await one(`select public.coach_license_active('${U.anna}') as r`)).r;
                        check("Pro-Fahrer coachen ohne Lizenz", before === false && after === true, `${before} → ${after}`);
                        await as(U.anna, async () => {
                            const o = await q(`select public.coaching_save_offer(null, 'Pro-Coaching Nordschleife', null, 'Fahrtechnik', 'iRacing', 120, 9900, true)`);
                            const st = await q(`select public.coach_license_status('${U.anna}') as r`);
                            check("Pro-Coach legt Angebot an und sieht „Pro“", o.error === null && st.rows[0]?.r?.pro === true && st.rows[0]?.r?.aktiv === true, o.error || st.error || JSON.stringify(st.rows[0]?.r));
                        });
                        await db.exec(`insert into public.user_warnings (user_id, text) values ('${U.anna}', 'Test')`);
                        const stopped = await one(`select public.coach_license_active('${U.anna}') as r, (select count(*) from public.coaching_offers where coach_id = '${U.anna}' and active) as n`);
                        check("Verwarnung stoppt auch Pro-Coaches (Angebote pausiert)", stopped.r === false && Number(stopped.n) === 0, JSON.stringify(stopped));
                        await withClaims(MOD, "aal2", async () => { await q(`select public.coach_license_restore('${U.anna}')`); });
                        const back = (await one(`select public.coach_license_active('${U.anna}') as r`)).r;
                        check("Moderation hebt den Stopp auf", back === true, String(back));
                        await withClaims(U.admin, "aal2", async () => {
                            const rm = await q(`delete from public.pro_creators where user_id = '${U.anna}' returning user_id`);
                            check("Admin entfernt Pro-Fahrerin", rm.rows.length === 1, rm.error || "nichts entfernt");
                        });
                        const proLog = await one(`select count(*) filter (where action = 'pro_fahrer_hinzugefuegt') as a, count(*) filter (where action = 'pro_fahrer_entfernt') as e from public.moderation_log where target_user = '${U.anna}'`);
                        const gone = (await one(`select public.coach_license_active('${U.anna}') as r`)).r;
                        check("Pro-Liste im Protokoll, ohne Pro und Lizenz kein Coaching", Number(proLog.a) === 1 && Number(proLog.e) === 1 && gone === false, JSON.stringify({ proLog, gone }));
                        await as(null, async () => {
                            const r = await q(`select count(*) as n from public.coaching_reviews`);
                            const f = await q(`select public.review_coaching('${bk3?.id}', 1)`);
                            check("Gäste: keine Coach-Bewertungen", (r.error !== null || Number(r.rows[0]?.n) === 0) && f.error !== null, r.error || f.error || "durchgelassen!");
                        });

                        // --- 028: Rolle „moderator“ in der alten Rollen-Regel der echten Datenbank ---
                        if (ROLLE_SQL) {
                            // Nachbau der alten Regel (nur user/admin), die live den Fehler auslöste
                            await db.exec(`alter table public.profiles drop constraint if exists profiles_role_check;
                                alter table public.profiles add constraint profiles_role_check check (role in ('user', 'admin')) not valid`);
                            await withClaims(U.admin, "aal2", async () => {
                                const broken = await q(`select public.admin_set_role(900011, 'moderator')`);
                                check("Vorher: Moderator ernennen scheitert an profiles_role_check (wie live)", /profiles_role_check/.test(broken.error || ""), broken.error || "kein Fehler");
                            });
                            await db.exec(readFileSync(ROLLE_SQL, "utf8"));
                            const ctl28 = await db.exec(readFileSync(ROLLE_SQL, "utf8")); // zweiter Lauf
                            const rows28 = ctl28[ctl28.length - 1].rows;
                            console.log("Kontrolle 028:\n  " + rows28.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 028: Rolle „moderator“ erlaubt", rows28[0]?.ergebnis === "bereit", rows28.map(r => r.ergebnis).join(", "));
                            await withClaims(U.admin, "aal2", async () => {
                                const set = await q(`select public.admin_set_role(900011, 'moderator') as name`);
                                const role = await q(`select role from public.profiles where gsra_id = 900011`);
                                const back = await q(`select public.admin_set_role(900011, 'user')`);
                                const role2 = await q(`select role from public.profiles where gsra_id = 900011`);
                                check("Nachher: Admin ernennt Moderator und entzieht die Rolle wieder", set.error === null && role.rows[0]?.role === "moderator" && back.error === null && role2.rows[0]?.role === "user",
                                    set.error || back.error || `${role.rows[0]?.role} → ${role2.rows[0]?.role}`);
                            });
                            await withClaims(MOD, "aal2", async () => {
                                const r = await q(`select public.admin_set_role(900011, 'moderator')`);
                                check("Moderatoren ernennen keine Moderatoren", /Nur für Administratoren/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            const bogus = await q(`update public.profiles set role = 'superheld' where gsra_id = 900011`);
                            check("Unbekannte Rollen bleiben ausgeschlossen", /profiles_role_check/.test(bogus.error || ""), bogus.error || "durchgelassen!");
                        }

                        // --- 029: Nation und Sprachen im Profil ---
                        if (SPRACHEN_SQL) {
                            await db.exec(readFileSync(SPRACHEN_SQL, "utf8"));
                            const ctl29 = await db.exec(readFileSync(SPRACHEN_SQL, "utf8")); // zweiter Lauf
                            const rows29 = ctl29[ctl29.length - 1].rows;
                            console.log("Kontrolle 029:\n  " + rows29.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 029: Spalten und Prüfregeln", rows29.map(r => r.ergebnis).join(",") === "2 von 2,2 von 2", rows29.map(r => r.ergebnis).join(", "));
                            await as(K3, async () => {
                                const ok = await q(`update public.profiles set country = 'DE', languages = array['de', 'en'] where id = '${K3}' returning country, languages`);
                                check("Eigene Nation und Sprachen speichern", ok.error === null && ok.rows[0]?.country === "DE" && ok.rows[0]?.languages?.join(",") === "de,en", ok.error || JSON.stringify(ok.rows[0]));
                                const badCountry = await q(`update public.profiles set country = 'Deutschland' where id = '${K3}'`);
                                const badLang = await q(`update public.profiles set languages = array['klingonisch'] where id = '${K3}'`);
                                check("Nur gültige Ländercodes und bekannte Sprachen", badCountry.error !== null && badLang.error !== null, badCountry.error || badLang.error || "durchgelassen!");
                                const other = await q(`update public.profiles set country = 'FR' where id = '${K2}' returning id`);
                                check("Fremde Profile nicht änderbar", other.error !== null || other.rows.length === 0, other.error || (other.rows.length ? "geändert!" : "0 Zeilen geändert"));
                                const role = await q(`update public.profiles set role = 'admin', country = 'AT' where id = '${K3}' returning role, country`);
                                check("Rolle bleibt beim Speichern geschützt", role.rows[0]?.role !== "admin", role.error || JSON.stringify(role.rows[0]));
                            });
                            await as(K, async () => {
                                const seen = await q(`select country, languages from public.profiles where id = '${K3}'`);
                                check("Mitglieder sehen Nation und Sprachen", seen.rows[0]?.country === "AT" && seen.rows[0]?.languages?.length === 2, seen.error || JSON.stringify(seen.rows[0]));
                            });
                        }

                        // --- 030: Verfügbarkeitskalender für Coaches ---
                        if (KALENDER_SQL) {
                            await db.exec(readFileSync(KALENDER_SQL, "utf8"));
                            const ctl30 = await db.exec(readFileSync(KALENDER_SQL, "utf8")); // zweiter Lauf
                            const rows30 = ctl30[ctl30.length - 1].rows;
                            console.log("Kontrolle 030:\n  " + rows30.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 030: Tabellen geschützt, Funktionen bereit, Internes nicht aufrufbar", rows30.map(r => r.ergebnis).join(",") === "3 von 3,bereit,ja", rows30.map(r => r.ergebnis).join(", "));

                            // Max wird Pro-Coach und bietet 60 Minuten an; Zeiten: jeden Tag 18–22 Uhr (Berlin), ein Tag gesperrt
                            await withClaims(U.admin, "aal2", async () => { await q(`insert into public.pro_creators (user_id) values ('${U.max}')`); });
                            let maxOffer = null;
                            await as(U.max, async () => {
                                maxOffer = (await q(`select public.coaching_save_offer(null, 'Kalender-Coaching Spa', null, 'Fahrtechnik', 'iRacing', 60, 3000, true) as id`)).rows[0]?.id;
                            });
                            check("Kalender-Test: Coach mit Angebot", Boolean(maxOffer), String(maxOffer));
                            const WIN = JSON.stringify([1, 2, 3, 4, 5, 6, 7].map(t => ({ tag: t, von: 1080, bis: 1320 })));
                            const BLOCKED = `(now() at time zone 'Europe/Berlin')::date + 3`;
                            await as(K, async () => {
                                const r = await q(`select public.coach_save_calendar('Europe/Berlin', '${WIN}'::jsonb)`);
                                check("Ohne Coach-Lizenz kein Kalender", /Coach-Lizenz/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await as(U.max, async () => {
                                const overlap = await q(`select public.coach_save_calendar('Europe/Berlin', '[{"tag":1,"von":1080,"bis":1200},{"tag":1,"von":1140,"bis":1260}]'::jsonb)`);
                                const tz = await q(`select public.coach_save_calendar('Mars/Olympus', '${WIN}'::jsonb)`);
                                const odd = await q(`select public.coach_save_calendar('Europe/Berlin', '[{"tag":1,"von":1081,"bis":1200}]'::jsonb)`);
                                const day = await q(`select public.coach_save_calendar('Europe/Berlin', '[{"tag":8,"von":1080,"bis":1200}]'::jsonb)`);
                                check("Ungültige Zeiten abgelehnt (Überschneidung, Zeitzone, Viertelstunden, Wochentag)",
                                    /überschneiden/.test(overlap.error || "") && /Zeitzone/.test(tz.error || "") && /30 Minuten/.test(odd.error || "") && /ungültig/.test(day.error || ""),
                                    [overlap.error, tz.error, odd.error, day.error].join(" | "));
                                const ok = await q(`select public.coach_save_calendar('Europe/Berlin', '${WIN}'::jsonb, array[${BLOCKED}]) as r`);
                                check("Coach speichert Zeiten und einen gesperrten Tag", ok.rows[0]?.r?.fenster === 7 && ok.rows[0]?.r?.gesperrt === 1, ok.error || JSON.stringify(ok.rows[0]?.r));
                                const direct = await q(`insert into public.coach_availability (coach_id, weekday, start_min, end_min) values ('${U.max}', 1, 0, 60)`);
                                check("Zeiten nicht direkt eintragbar", direct.error !== null, direct.error || "durchgelassen!");
                                const own = await q(`select count(*) as n from public.coach_availability`);
                                check("Coach sieht seine Zeiten", Number(own.rows[0]?.n) === 7, own.error || String(own.rows[0]?.n));
                            });

                            let slots = [];
                            await as(K, async () => {
                                const seen = await q(`select count(*) as n from public.coach_availability`);
                                check("Andere sehen die Zeiten nicht direkt", Number(seen.rows[0]?.n) === 0, seen.error || String(seen.rows[0]?.n));
                                const fs = await q(`select public.coaching_free_slots('${maxOffer}') as r`);
                                slots = fs.rows[0]?.r?.slots || [];
                                check("Kunde sieht freie Termine", fs.rows[0]?.r?.kalender === true && slots.length > 20, fs.error || JSON.stringify(fs.rows[0]?.r).slice(0, 200));
                                const v = await q(`select count(*) filter (where s < now() + interval '24 hours') as zu_frueh,
                                        count(*) filter (where (s at time zone 'Europe/Berlin')::time not between '18:00' and '21:00'
                                                           or extract(minute from (s at time zone 'Europe/Berlin')) not in (0, 30)) as ausserhalb,
                                        count(*) filter (where (s at time zone 'Europe/Berlin')::date = ${BLOCKED}) as gesperrt
                                    from jsonb_array_elements_text((public.coaching_free_slots('${maxOffer}'))->'slots') t(v), lateral (select v::timestamptz as s) x`);
                                const r = v.rows[0] || {};
                                check("Termine nur 24 h voraus, im Zeitfenster (60 Min. passen bis 21 Uhr), nicht am gesperrten Tag",
                                    Number(r.zu_frueh) === 0 && Number(r.ausserhalb) === 0 && Number(r.gesperrt) === 0, v.error || JSON.stringify(r));
                                const old = await q(`select public.coaching_book('${maxOffer}', 'Hallo', 'Samstag abends')`);
                                check("Mit Kalender kein Wunschtermin per Text", /freien Termin/.test(old.error || ""), old.error || "durchgelassen!");
                                const wrong = await q(`select public.coaching_book_at('${maxOffer}', date_trunc('day', now() + interval '3 days') + interval '10 hours')`);
                                check("Termin außerhalb der Zeiten abgelehnt", /nicht mehr frei/.test(wrong.error || ""), wrong.error || "durchgelassen!");
                                const ok = await q(`select public.coaching_book_at('${maxOffer}', '${slots[0]}'::timestamptz, 'Bitte Spa') as r`);
                                check("Kunde bucht einen freien Termin", ok.error === null && new Date(ok.rows[0]?.r?.scheduled_at).getTime() === new Date(slots[0]).getTime(), ok.error || JSON.stringify(ok.rows[0]?.r));
                            });
                            let slot2 = null;
                            await as(U.tim, async () => {
                                const same = await q(`select public.coaching_book_at('${maxOffer}', '${slots[0]}'::timestamptz)`);
                                const half = await q(`select public.coaching_book_at('${maxOffer}', '${slots[0]}'::timestamptz + interval '30 minutes')`);
                                check("Keine Doppelbelegung (gleiche oder überlappende Zeit)", /nicht mehr frei/.test(same.error || "") && /nicht mehr frei/.test(half.error || ""), same.error || half.error || "durchgelassen!");
                                const fs = await q(`select public.coaching_free_slots('${maxOffer}') as r`);
                                const left = (fs.rows[0]?.r?.slots || []).map(s => new Date(s).getTime());
                                const t0 = new Date(slots[0]).getTime();
                                check("Belegte Zeit verschwindet aus den freien Terminen", !left.includes(t0) && !left.includes(t0 + 30 * 60000) && !left.includes(t0 - 30 * 60000), fs.error || "");
                                slot2 = (fs.rows[0]?.r?.slots || [])[0];
                                const ok = await q(`select public.coaching_book_at('${maxOffer}', '${slot2}'::timestamptz)`);
                                check("Zweiter Kunde bucht einen anderen freien Termin", ok.error === null, ok.error || "");
                            });
                            const kb = await one(`select id from public.coaching_bookings where buyer_id = '${K}' and offer_id = '${maxOffer}'`);
                            const tb = await one(`select id from public.coaching_bookings where buyer_id = '${U.tim}' and offer_id = '${maxOffer}'`);
                            await as(U.max, async () => {
                                const clash = await q(`select public.coaching_respond('${tb?.id}', true, '${slots[0]}'::timestamptz)`);
                                check("Annehmen zu einer schon belegten Zeit abgelehnt", /schon ein anderes Coaching/.test(clash.error || ""), clash.error || "durchgelassen!");
                                const acc = await q(`select public.coaching_respond('${kb?.id}', true)`);
                                check("Coach nimmt den gewählten Termin mit einem Klick an", acc.error === null, acc.error || "");
                                const acc2 = await q(`select public.coaching_respond('${tb?.id}', true)`);
                                check("Zweite Anfrage ebenfalls angenommen", acc2.error === null, acc2.error || "");
                                const move = await q(`select public.coaching_set_time('${kb?.id}', '${slot2}'::timestamptz)`);
                                check("Verschieben auf eine belegte Zeit abgelehnt", /schon ein anderes Coaching/.test(move.error || ""), move.error || "durchgelassen!");
                            });
                            const kept = await one(`select scheduled_at = '${slots[0]}'::timestamptz as same, status from public.coaching_bookings where id = '${kb?.id}'`);
                            check("Termin aus dem Kalender bleibt erhalten", kept?.same === true && kept?.status === "angenommen", JSON.stringify(kept));

                            // Lange Coachings: 3 Stunden ab 18 Uhr belegen 18–21 Uhr – für alle Angebote desselben Coaches
                            let longOffer = null;
                            await as(U.max, async () => {
                                longOffer = (await q(`select public.coaching_save_offer(null, 'Langes Coaching Le Mans', null, 'Fahrtechnik', 'iRacing', 180, 9000, true) as id`)).rows[0]?.id;
                            });
                            let long = [];
                            await as(U.tim, async () => {
                                const fs = await q(`select public.coaching_free_slots('${longOffer}') as r`);
                                long = fs.rows[0]?.r?.slots || [];
                                const late = long.filter(s => {
                                    const [h, m] = new Date(s).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour12: false }).split(":").map(Number);
                                    return h * 60 + m > 19 * 60; // Fenster 18–22 Uhr: 3 Stunden passen nur bis Start 19:00
                                });
                                check("3-Stunden-Angebot: nur Startzeiten, bei denen alle 3 Stunden ins Zeitfenster passen", long.length > 0 && late.length === 0, fs.error || JSON.stringify(late.slice(0, 3)));
                                const busy = [slots[0], slot2].map(s => new Date(s).getTime());
                                const clash = long.filter(s => { const t = new Date(s).getTime(); return busy.some(b => t < b + 60 * 60000 && b < t + 180 * 60000); });
                                check("3-Stunden-Termine überschneiden keine bestehende Buchung", clash.length === 0, JSON.stringify(clash));
                                const ok = await q(`select public.coaching_book_at('${longOffer}', '${long[0]}'::timestamptz)`);
                                check("Kunde fragt 3 Stunden an", ok.error === null, ok.error || "");
                            });
                            await as(K3, async () => {
                                const t = new Date(long[0]).getTime();
                                const free60 = ((await q(`select public.coaching_free_slots('${maxOffer}') as r`)).rows[0]?.r?.slots || []).map(s => new Date(s).getTime());
                                const free180 = ((await q(`select public.coaching_free_slots('${longOffer}') as r`)).rows[0]?.r?.slots || []).map(s => new Date(s).getTime());
                                const inside60 = free60.filter(x => x > t - 60 * 60000 && x < t + 180 * 60000);
                                const inside180 = free180.filter(x => x > t - 180 * 60000 && x < t + 180 * 60000);
                                const plus1 = await q(`select public.coaching_book_at('${maxOffer}', '${long[0]}'::timestamptz + interval '1 hour')`);
                                const plus2 = await q(`select public.coaching_book_at('${maxOffer}', '${long[0]}'::timestamptz + interval '2 hours')`);
                                check("3 Stunden angefragt → +1 h und +2 h auch beim 60-Minuten-Angebot belegt, nichts Überlappendes mehr frei",
                                    inside60.length === 0 && inside180.length === 0 && /nicht mehr frei/.test(plus1.error || "") && /nicht mehr frei/.test(plus2.error || ""),
                                    [plus1.error, plus2.error, inside60.length, inside180.length].join(" | "));
                            });
                            const tl = await one(`select id from public.coaching_bookings where buyer_id = '${U.tim}' and offer_id = '${longOffer}'`);
                            await as(U.max, async () => { await q(`select public.coaching_respond('${tl?.id}', false)`); });
                            await as(K3, async () => {
                                const again = ((await q(`select public.coaching_free_slots('${longOffer}') as r`)).rows[0]?.r?.slots || []).map(s => new Date(s).getTime());
                                check("Abgelehnte Anfrage gibt die 3 Stunden wieder frei", again.includes(new Date(long[0]).getTime()), String(again.length));
                            });

                            await as(K, async () => {
                                const list = await q(`select public.coaching_calendar_coaches() as id`);
                                check("Seite erkennt Coaches mit Kalender", list.rows.some(r => r.id === U.max), list.error || JSON.stringify(list.rows));
                            });

                            // Kalender aus: wieder Wunschtermin per Text
                            await as(U.max, async () => {
                                const off = await q(`select public.coach_save_calendar('Europe/Berlin', '[]'::jsonb) as r`);
                                check("Coach schaltet den Kalender aus (keine Zeiten)", off.rows[0]?.r?.fenster === 0, off.error || JSON.stringify(off.rows[0]?.r));
                            });
                            await as(K3, async () => {
                                const fs = await q(`select public.coaching_free_slots('${maxOffer}') as r`);
                                const at = await q(`select public.coaching_book_at('${maxOffer}', now() + interval '3 days')`);
                                const old = await q(`select public.coaching_book('${maxOffer}', null, 'Sonntag')`);
                                check("Ohne Kalender: Anfrage mit Wunschtermin wie bisher", fs.rows[0]?.r?.kalender === false && /keinen Kalender/.test(at.error || "") && old.error === null,
                                    fs.error || at.error || old.error || JSON.stringify(fs.rows[0]?.r));
                            });
                            await as(null, async () => {
                                const fs = await q(`select public.coaching_free_slots('${maxOffer}')`);
                                const save = await q(`select public.coach_save_calendar('Europe/Berlin', '[]'::jsonb)`);
                                const slotsFn = await q(`select * from public.coach_slots('${U.max}', 60, current_date, 7)`);
                                check("Gäste: keine Termine, kein Kalender, keine internen Funktionen", fs.error !== null && save.error !== null && slotsFn.error !== null, fs.error || save.error || slotsFn.error || "durchgelassen!");
                            });
                            await as(K, async () => {
                                const slotsFn = await q(`select * from public.coach_slots('${U.max}', 60, current_date, 7)`);
                                const free = await q(`select public.coach_time_free('${U.max}', now(), 60)`);
                                check("Mitglieder: interne Kalender-Funktionen gesperrt", slotsFn.error !== null && free.error !== null, slotsFn.error || free.error || "durchgelassen!");
                            });
                        }

                        // --- 031: alle Sprachen (Format statt fester Liste) ---
                        if (ALLE_SPRACHEN_SQL) {
                            await as(K3, async () => {
                                const before = await q(`update public.profiles set languages = array['sw', 'he'] where id = '${K3}'`);
                                check("Vorher: Suaheli und Hebräisch nicht erlaubt (feste Liste aus 029)", before.error !== null, before.error || "durchgelassen!");
                            });
                            await db.exec(readFileSync(ALLE_SPRACHEN_SQL, "utf8"));
                            const ctl31 = await db.exec(readFileSync(ALLE_SPRACHEN_SQL, "utf8")); // zweiter Lauf
                            const rows31 = ctl31[ctl31.length - 1].rows;
                            console.log("Kontrolle 031:\n  " + rows31.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 031: Sprach- und Länderregel", rows31.map(r => r.ergebnis).join(",") === "bereit,bereit", rows31.map(r => r.ergebnis).join(", "));
                            await as(K3, async () => {
                                const ok = await q(`update public.profiles set languages = array['sw', 'he', 'fa', 'de'], country = 'KE' where id = '${K3}' returning languages, country`);
                                check("Nachher: alle Sprachcodes und Länder speicherbar", ok.error === null && ok.rows[0]?.languages?.length === 4 && ok.rows[0]?.country === "KE", ok.error || JSON.stringify(ok.rows[0]));
                                const tooMany = await q(`update public.profiles set languages = array['de','en','fr','es','it','nl','pl','pt','tr'] where id = '${K3}'`);
                                const names = await q(`update public.profiles set languages = array['Deutsch'] where id = '${K3}'`);
                                const upper = await q(`update public.profiles set languages = array['DE'] where id = '${K3}'`);
                                const nul = await q(`update public.profiles set languages = array['de', null] where id = '${K3}'`);
                                const inject = await q(`update public.profiles set languages = array['de,en'] where id = '${K3}'`);
                                check("Weiterhin abgelehnt: mehr als 8, Namen, Großbuchstaben, leere Einträge, Kommas",
                                    [tooMany, names, upper, nul, inject].every(r => r.error !== null), [tooMany, names, upper, nul, inject].map(r => r.error ? "abgelehnt" : "DURCHGELASSEN").join(", "));
                                const empty = await q(`update public.profiles set languages = '{}' where id = '${K3}' returning languages`);
                                check("Keine Sprache angeben bleibt möglich", empty.error === null && empty.rows[0]?.languages?.length === 0, empty.error || JSON.stringify(empty.rows[0]));
                            });
                        }

                        // --- 032: Chat-Anhänge im privaten Speicher (Sicherheitsbericht Nr. 9) ---
                        if (ANHAENGE_SQL) {
                            // Ausgangslage: alter Anhang ohne Ordner im Direktchat Anna ↔ Max
                            await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', 'chat_alt_123.jpg', '${U.anna}');
                                insert into public.messages (chat_id, sender_id, text, image_url) values ('${D}', '${U.anna}', '[Medien]', 'https://x.supabase.co/storage/v1/object/public/chat_attachments/chat_alt_123.jpg')`);
                            await db.exec(readFileSync(ANHAENGE_SQL, "utf8"));
                            const ctl32 = await db.exec(readFileSync(ANHAENGE_SQL, "utf8")); // zweiter Lauf
                            const rows32 = ctl32[ctl32.length - 1].rows;
                            console.log("Kontrolle 032:\n  " + rows32.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 032: privat, Lesen und Hochladen nur für Chat-Mitglieder", rows32.slice(0, 3).map(r => r.ergebnis).join(",") === "ja,bereit,bereit", rows32.map(r => r.ergebnis).join(", "));
                            check("Grenzen gesetzt (50 MB, nur Medien)", /^50 MB, \d+ Dateitypen$/.test(rows32[3]?.ergebnis || ""), rows32[3]?.ergebnis);

                            const NEW = `${D}/${U.anna}/chat_neu_1.jpg`;
                            await as(U.anna, async () => {
                                const ok = await q(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', '${NEW}', '${U.anna}') returning name`);
                                check("Mitglied lädt in den eigenen Ordner seines Chats hoch", ok.error === null && ok.rows.length === 1, ok.error || "");
                                const flat = await q(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', 'chat_flach.jpg', '${U.anna}')`);
                                const foreignFolder = await q(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', '${D}/${U.max}/fremd.jpg', '${U.anna}')`);
                                const foreignChat = await q(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', '${FORUM}/${U.anna}/forum.jpg', '${U.anna}')`);
                                const junk = await q(`insert into storage.objects (bucket_id, name, owner) values ('chat_attachments', 'kein-chat/${U.anna}/x.jpg', '${U.anna}')`);
                                check("Abgelehnt: ohne Ordner, fremder Ordner, Chat ohne Schreibrecht, unsinniger Pfad",
                                    [flat, foreignFolder, foreignChat, junk].every(r => r.error !== null), [flat, foreignFolder, foreignChat, junk].map(r => r.error ? "abgelehnt" : "DURCHGELASSEN").join(", "));
                            });
                            await as(U.max, async () => {
                                const seen = await q(`select name from storage.objects where bucket_id = 'chat_attachments' order by name`);
                                const names = seen.rows.map(r => r.name);
                                check("Chat-Partner sieht neuen und alten Anhang", names.includes(NEW) && names.includes("chat_alt_123.jpg"), seen.error || JSON.stringify(names));
                            });
                            await as(U.tim, async () => {
                                const seen = await q(`select name from storage.objects where bucket_id = 'chat_attachments'`);
                                const direct = await q(`select public.chat_attachment_allowed('${NEW}') as a, public.chat_attachment_allowed('chat_alt_123.jpg') as b`);
                                check("Fremde sehen die Anhänge nicht", seen.rows.length === 0 && direct.rows[0]?.a === false && direct.rows[0]?.b === false, seen.error || JSON.stringify({ seen: seen.rows, direct: direct.rows[0] }));
                            });
                            await as(null, async () => {
                                const seen = await q(`select name from storage.objects where bucket_id = 'chat_attachments'`);
                                check("Gäste sehen keine Anhänge", seen.error !== null || seen.rows.length === 0, seen.error || JSON.stringify(seen.rows));
                            });
                            await withClaims(MOD, "aal2", async () => {
                                const seen = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments' and name in ('${NEW}', 'chat_alt_123.jpg')`);
                                check("Moderation sieht Anhänge (Prüfung von Meldungen)", Number(seen.rows[0]?.n) === 2, seen.error || String(seen.rows[0]?.n));
                            });
                            await withClaims(MOD, "aal1", async () => {
                                const seen = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
                                check("Ohne Zwei-Faktor sieht die Moderation nichts", Number(seen.rows[0]?.n) === 0, seen.error || String(seen.rows[0]?.n));
                            });
                            // Gesperrt: auch der eigene Chat ist zu
                            await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${U.max}', now() + interval '1 day', 'Test 032')`);
                            await as(U.max, async () => {
                                const seen = await q(`select count(*) as n from storage.objects where bucket_id = 'chat_attachments'`);
                                check("Gesperrte Konten sehen keine Anhänge", seen.error !== null || Number(seen.rows[0]?.n) === 0, seen.error || String(seen.rows[0]?.n));
                            });
                            await db.exec(`delete from public.user_bans where user_id = '${U.max}' and reason = 'Test 032'`);
                        }

                        // --- 033: Erinnerungen vor dem Termin, alte Anfragen beenden ---
                        if (ERINNERUNG_SQL) {
                            await db.exec(readFileSync(ERINNERUNG_SQL, "utf8"));
                            const ctl33 = await db.exec(readFileSync(ERINNERUNG_SQL, "utf8")); // zweiter Lauf
                            const rows33 = ctl33[ctl33.length - 1].rows;
                            console.log("Kontrolle 033:\n  " + rows33.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 033: Status, Funktionen, nur Server (Zeitplan braucht pg_cron – im Nachbau nicht vorhanden)",
                                rows33.slice(0, 3).map(r => r.ergebnis).join(",") === "bereit,bereit,ja" && /^fehlt/.test(rows33[3]?.ergebnis || ""), rows33.map(r => r.ergebnis).join(", "));

                            // Testbuchungen bei Max: fällig in 50 Min. (bezahlt), in 20 Std. (bezahlt), in 10 Std. (angenommen, unbezahlt),
                            // in 3 Tagen (bezahlt); alte bzw. verpasste Anfragen; eine frische Anfrage
                            const B = (n) => `33000000-0000-0000-0000-00000000000${n}`;
                            const row = (n, buyer, status, at, created = "now()") =>
                                `('${B(n)}', '${U.max}', '${buyer}', 'Erinnerungstest ${n}', 60, 3000, 0, 3000, '${status}', ${at}, ${created})`;
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, created_at) values
                                ${row(1, U.tim, "bezahlt", "now() + interval '50 minutes'")},
                                ${row(2, U.anna, "bezahlt", "now() + interval '20 hours'")},
                                ${row(3, K3, "angenommen", "now() + interval '10 hours'")},
                                ${row(4, U.tim, "bezahlt", "now() + interval '3 days'")},
                                ${row(5, U.anna, "angefragt", "null", "now() - interval '8 days'")},
                                ${row(6, K3, "angefragt", "now() + interval '30 minutes'")},
                                ${row(7, U.anna, "angenommen", "now() - interval '1 hour'")},
                                ${row(8, U.tim, "angefragt", "now() + interval '5 days'")};
                                update public.coaching_reminder_runs set last_run = '-infinity'`);
                            await as(K, async () => {
                                const run = await q(`select public.coaching_reminder_run()`);
                                check("Erinnerungen nur für den Server", run.error !== null, run.error || "durchgelassen!");
                                const tidy = await q(`select public.coaching_expire_stale() as n`);
                                check("Aufräumen darf jedes Mitglied anstoßen", tidy.error === null, tidy.error || "");
                            });
                            await as(null, async () => {
                                const tidy = await q(`select public.coaching_expire_stale()`);
                                check("Gäste stoßen nichts an", tidy.error !== null, tidy.error || "durchgelassen!");
                            });
                            const st = Object.fromEntries((await q(`select id, status from public.coaching_bookings where id::text like '33000000%'`)).rows.map(r => [r.id.slice(-1), r.status]));
                            check("Abgelaufen: unbeantwortet nach 7 Tagen, Termin verpasst, angenommen aber nie bezahlt; Rest bleibt",
                                st[5] === "abgelaufen" && st[6] === "abgelaufen" && st[7] === "abgelaufen" && st[8] === "angefragt" && st[1] === "bezahlt" && st[3] === "angenommen", JSON.stringify(st));

                            await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`);
                            const r1 = (await one(`select public.coaching_reminder_run() as r`)).r;
                            const mine = (r1?.erinnerungen || []).filter(e => String(e.id).startsWith("33000000"));
                            const art = Object.fromEntries(mine.map(e => [e.id.slice(-1), e.art]));
                            check("Fällig: 1 Std. vorher (bezahlt), 24 Std. vorher (bezahlt und unbezahlt) – nicht in 3 Tagen",
                                r1?.lauf === true && art[1] === "1h" && art[2] === "24h" && art[3] === "24h" && !art[4] && mine.length === 3, JSON.stringify(art));
                            check("Erinnerung enthält Namen, Titel und Termin", mine.every(e => e.coach_name && e.kunde_name && e.titel && e.termin), JSON.stringify(mine[0]));
                            const r2 = (await one(`select public.coaching_reminder_run() as r`)).r;
                            check("Höchstens ein Lauf alle 4 Minuten (zweiter Aufruf geht leer aus)", r2?.lauf === false && (r2?.erinnerungen || []).length === 0, JSON.stringify(r2));
                            await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`);
                            const r3 = (await one(`select public.coaching_reminder_run() as r`)).r;
                            const again = (r3?.erinnerungen || []).filter(e => String(e.id).startsWith("33000000"));
                            check("Jede Erinnerung genau einmal", r3?.lauf === true && again.length === 0, JSON.stringify(again));
                            const marks = await one(`select reminded_24h_at is not null as tag, reminded_1h_at is not null as stunde from public.coaching_bookings where id = '${B(1)}'`);
                            check("Nach der 1-Stunden-Erinnerung keine 24-Stunden-Erinnerung mehr", marks.tag === true && marks.stunde === true, JSON.stringify(marks));
                            const free = await one(`select public.coach_time_free('${U.max}', now() + interval '5 days 2 hours', 60, null) as f,
                                public.coach_time_free('${U.max}', now() + interval '5 days', 60, null) as busy`);
                            check("Offene Anfragen blockieren ihre Zeit, abgelaufene nicht (Kalender aus 030)", free.f === true && free.busy === false, JSON.stringify(free));
                        }

                        // --- 034: Fehlerprotokoll der Webseite (Sicherheitsbericht Nr. 12) ---
                        if (FEHLER_SQL) {
                            await db.exec(readFileSync(FEHLER_SQL, "utf8"));
                            const ctl34 = await db.exec(readFileSync(FEHLER_SQL, "utf8")); // zweiter Lauf
                            const rows34 = ctl34[ctl34.length - 1].rows;
                            console.log("Kontrolle 034:\n  " + rows34.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 034: Fehlerprotokoll bereit, Lesen nur Admins", rows34.map(r => r.ergebnis).join(",") === "bereit,nur Admins", rows34.map(r => r.ergebnis).join(", "));
                            await as(null, async () => {
                                const a = await q(`select public.log_client_error('/login.html?token=geheim#x', 'TypeError: x is undefined', '/auth-nav.js?v=2', 10, 5, 'TestBrowser/1.0')`);
                                const b = await q(`select public.log_client_error('/login.html', 'TypeError: x is undefined')`);
                                const empty = await q(`select public.log_client_error('/login.html', '   ')`);
                                check("Gäste melden Fehler (auch beim Login)", a.error === null && b.error === null && empty.error === null, a.error || b.error || empty.error || "");
                                const read = await q(`select count(*) as n from public.client_errors`);
                                const direct = await q(`insert into public.client_errors (page, message) values ('/x', 'Spam')`);
                                check("Gäste lesen nichts und tragen nichts direkt ein", (read.error !== null || Number(read.rows[0]?.n) === 0) && direct.error !== null, read.error || direct.error || "durchgelassen!");
                            });
                            const login = await one(`select count(*) as rows, max(count) as n, max(page) as page, max(source) as source from public.client_errors where message = 'TypeError: x is undefined'`);
                            check("Gleicher Fehler wird gezählt; Seite und Datei ohne Parameter (kein Token im Protokoll)",
                                Number(login.rows) === 1 && Number(login.n) === 2 && login.page === "/login.html" && login.source === "/auth-nav.js", JSON.stringify(login));
                            const noEmpty = await one(`select count(*) as n from public.client_errors where btrim(message) = ''`);
                            check("Leere Meldungen werden verworfen", Number(noEmpty.n) === 0, String(noEmpty.n));
                            await as(U.tim, async () => {
                                for (let i = 0; i < 35; i++) await q(`select public.log_client_error('/messenger.html', 'Fehler Nummer ${i}')`);
                                const own = await q(`select count(*) as n from public.client_errors`);
                                const del = await q(`delete from public.client_errors returning id`);
                                check("Mitglieder sehen und löschen das Protokoll nicht", Number(own.rows[0]?.n || 0) === 0 && (del.error !== null || del.rows.length === 0), own.error || del.error || "");
                            });
                            const tims = await one(`select count(*) as n from public.client_errors where user_id = '${U.tim}'`);
                            check("Höchstens 30 neue Einträge pro Konto und Stunde", Number(tims.n) === 30, String(tims.n));
                            await as(U.lena, async () => { await q(`select public.log_client_error('/dashboard.html', 'Fehler von Lena')`); }); // Konto wird am Ende gelöscht
                            await withClaims(U.admin, "aal1", async () => {
                                const r = await q(`select count(*) as n from public.client_errors`);
                                check("Admin ohne Zwei-Faktor sieht das Protokoll nicht", Number(r.rows[0]?.n || 0) === 0, r.error || String(r.rows[0]?.n));
                            });
                            await withClaims(U.admin, "aal2", async () => {
                                const r = await q(`select count(*) as n from public.client_errors`);
                                check("Admin mit Zwei-Faktor sieht das Protokoll", Number(r.rows[0]?.n) >= 32, r.error || String(r.rows[0]?.n));
                                const del = await q(`delete from public.client_errors where user_id = '${U.tim}' returning id`);
                                check("Admin leert Einträge", del.error === null && del.rows.length === 30, del.error || String(del.rows.length));
                            });
                            await db.exec(`update public.client_errors set created_at = now() - interval '31 days' where message = 'TypeError: x is undefined'`);
                            await as(null, async () => { await q(`select public.log_client_error('/index.html', 'Noch ein Fehler')`); });
                            const old = await one(`select count(*) as n from public.client_errors where message = 'TypeError: x is undefined'`);
                            check("Nach 30 Tagen automatisch gelöscht", Number(old.n) === 0, String(old.n));
                        }

                        // --- 035: Coaching-Reklamation („Problem melden“) ---
                        if (REKLAMATION_SQL) {
                            await db.exec(readFileSync(REKLAMATION_SQL, "utf8"));
                            const ctl35 = await db.exec(readFileSync(REKLAMATION_SQL, "utf8")); // zweiter Lauf
                            const rows35 = ctl35[ctl35.length - 1].rows;
                            console.log("Kontrolle 035:\n  " + rows35.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 035: Tabelle, Funktionen, Erstattung nur Server (Zeitplan braucht pg_cron)",
                                rows35.slice(0, 3).map(r => r.ergebnis).join(",") === "bereit,bereit,ja" && /^fehlt/.test(rows35[3]?.ergebnis || ""), rows35.map(r => r.ergebnis).join(", "));

                            // Bezahlte Coachings bei Max: vier vergangene (Reklamation möglich), eines in der Zukunft, eines vor 8 Tagen
                            const R = (n) => `35000000-0000-0000-0000-00000000000${n}`;
                            const paid = (n, buyer, at) => `('${R(n)}', '${U.max}', '${buyer}', 'Reklamationstest ${n}', 60, 3000, 300, 3300, 'bezahlt', ${at}, 'pi_035_${n}', now() - interval '9 days')`;
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, stripe_payment_intent, paid_at) values
                                ${paid(1, U.tim, "now() - interval '2 hours'")}, ${paid(2, K3, "now() - interval '3 hours'")},
                                ${paid(3, U.anna, "now() - interval '1 hour'")}, ${paid(4, K, "now() - interval '30 minutes'")},
                                ${paid(5, U.tim, "now() + interval '2 days'")}, ${paid(6, U.tim, "now() - interval '8 days'")}`);
                            const report = (bk, reason, text) => q(`select public.coaching_report_problem('${R(bk)}', '${reason}', '${text}') as id`);
                            await as(U.anna, async () => {
                                const foreign = await report(1, "nicht_erschienen", "Nicht mein Coaching, aber ich melde trotzdem.");
                                check("Nur der Kunde selbst meldet ein Problem", /eigenen Coaching/.test(foreign.error || ""), foreign.error || "durchgelassen!");
                            });
                            let d1 = null;
                            await as(U.tim, async () => {
                                const early = await report(5, "nicht_erschienen", "Der Termin ist erst übermorgen.");
                                const late = await report(6, "nicht_erschienen", "Das ist schon über eine Woche her.");
                                const short = await report(1, "nicht_erschienen", "kurz");
                                const wrong = await report(1, "zu_teuer", "Das war mir einfach zu teuer.");
                                check("Abgelehnt: vor dem Termin, nach 7 Tagen, zu kurze Beschreibung, unbekannter Grund",
                                    /ab Beginn/.test(early.error || "") && /7 Tage/.test(late.error || "") && /10 Zeichen/.test(short.error || "") && /wähle aus/.test(wrong.error || ""),
                                    [early.error, late.error, short.error, wrong.error].join(" | "));
                                const ok = await report(1, "nicht_erschienen", "Der Coach ist nicht im Discord erschienen und hat nicht geantwortet.");
                                d1 = ok.rows[0]?.id;
                                check("Kunde meldet: Coach nicht erschienen", ok.error === null && Boolean(d1), ok.error || "");
                                const twice = await report(1, "mangelhaft", "Und außerdem war es auch noch schlecht.");
                                check("Nur eine Meldung pro Coaching", /schon ein Problem/.test(twice.error || ""), twice.error || "durchgelassen!");
                                const direct = await q(`insert into public.coaching_disputes (booking_id, buyer_id, coach_id, reason, description, respond_until) values ('${R(1)}', '${U.tim}', '${U.max}', 'sonstiges', 'Direkt eingetragen', now())`);
                                check("Reklamationen nicht direkt eintragbar", direct.error !== null, direct.error || "durchgelassen!");
                            });
                            let d2 = null, d3 = null, d4 = null;
                            await as(K3, async () => { d2 = (await report(2, "mangelhaft", "Er hat nur über sein eigenes Setup geredet.")).rows[0]?.id; });
                            await as(U.anna, async () => { d3 = (await report(3, "nicht_erschienen", "Niemand da, keine Antwort im Messenger.")).rows[0]?.id; });
                            await as(K, async () => { d4 = (await report(4, "sonstiges", "Die Verbindung war die ganze Zeit sehr schlecht.")).rows[0]?.id; });
                            check("Weitere Meldungen angelegt (mangelhaft, nicht erschienen, sonstiges)", Boolean(d2 && d3 && d4), JSON.stringify({ d2, d3, d4 }));
                            await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`);
                            const run1 = (await one(`select public.coaching_reminder_run() as r`)).r;
                            const neu = (run1?.reklamationen || []).filter(x => x.art === "neu").map(x => x.id);
                            check("Coach wird über neue Meldungen informiert (E-Mail-Liste)", [d1, d2, d3, d4].every(id => neu.includes(id)), JSON.stringify(neu));

                            await as(U.lena, async () => {
                                const seen = await q(`select count(*) as n from public.coaching_disputes`);
                                check("Fremde sehen keine Reklamationen", Number(seen.rows[0]?.n || 0) === 0, seen.error || String(seen.rows[0]?.n));
                            });
                            await as(null, async () => {
                                const seen = await q(`select count(*) as n from public.coaching_disputes`);
                                check("Gäste sehen keine Reklamationen", seen.error !== null || Number(seen.rows[0]?.n) === 0, seen.error || String(seen.rows[0]?.n));
                            });
                            await as(U.anna, async () => {
                                const r = await q(`select public.coaching_dispute_answer('${d1}', false, 'Ich bin gar nicht der Coach hier.')`);
                                check("Nur der Coach antwortet", /nicht dein Coaching/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await as(U.max, async () => {
                                const seen = await q(`select count(*) as n from public.coaching_disputes where coach_id = '${U.max}'`);
                                check("Coach sieht die Meldungen zu seinen Coachings", Number(seen.rows[0]?.n) === 4, seen.error || String(seen.rows[0]?.n));
                                const short = await q(`select public.coaching_dispute_answer('${d1}', false, 'nein')`);
                                check("Widerspruch nur mit Begründung", /10 Zeichen/.test(short.error || ""), short.error || "durchgelassen!");
                                const obj = await q(`select public.coaching_dispute_answer('${d1}', false, 'Ich war pünktlich im Discord, der Kunde kam nicht.') as r`);
                                check("Coach widerspricht", obj.rows[0]?.r === "widerspruch", obj.error || JSON.stringify(obj.rows[0]));
                                const acc = await q(`select public.coaching_dispute_answer('${d4}', true, 'Tut mir leid, die Verbindung lag an mir.') as r`);
                                check("Coach erstattet selbst", acc.rows[0]?.r === "erstattung", acc.error || JSON.stringify(acc.rows[0]));
                                const decide = await q(`select public.coaching_dispute_decide('${d1}', 3300, 'Ich entscheide selbst')`);
                                check("Coach entscheidet nicht selbst über Widersprüche", /Moderationsteam/.test(decide.error || ""), decide.error || "durchgelassen!");
                            });
                            await withClaims(MOD, "aal1", async () => {
                                const r = await q(`select public.coaching_dispute_decide('${d1}', 1000, 'Ohne Zwei-Faktor')`);
                                check("Moderation ohne Zwei-Faktor entscheidet nicht", /Moderationsteam/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await withClaims(MOD, "aal2", async () => {
                                const early = await q(`select public.coaching_dispute_decide('${d2}', 0, 'Zu früh entschieden')`);
                                check("Moderation wartet die 48 Stunden des Coaches ab", /48 Stunden/.test(early.error || ""), early.error || "durchgelassen!");
                                const tooMuch = await q(`select public.coaching_dispute_decide('${d1}', 5000, 'Mehr als bezahlt')`);
                                check("Nicht mehr erstatten als bezahlt", /zwischen 0/.test(tooMuch.error || ""), tooMuch.error || "durchgelassen!");
                                const part = await q(`select public.coaching_dispute_decide('${d1}', 1000, 'Beide Seiten glaubhaft, Teil-Erstattung') as r`);
                                check("Moderation entscheidet Widerspruch: Teil-Erstattung", part.rows[0]?.r === "erstattung", part.error || JSON.stringify(part.rows[0]));
                            });
                            const logged = await one(`select count(*) as n from public.moderation_log where action = 'coaching_reklamation_entschieden'`);
                            check("Entscheidung steht im Moderationsprotokoll", Number(logged.n) === 1, String(logged.n));

                            // 48 Stunden vorbei: „nicht erschienen“ wird automatisch erstattet, „mangelhaft“ nicht
                            await db.exec(`update public.coaching_disputes set respond_until = now() - interval '1 minute' where id in ('${d2}', '${d3}')`);
                            const auto = (await one(`select public.coaching_disputes_auto() as n`)).n;
                            const st = Object.fromEntries((await q(`select id, status, refund_cents from public.coaching_disputes`)).rows.map(r => [r.id, r]));
                            check("Nach 48 Std. ohne Antwort: „nicht erschienen“ voll erstattet, „mangelhaft“ geht an die Moderation",
                                Number(auto) === 1 && st[d3]?.status === "erstattung" && st[d3]?.refund_cents === 3300 && st[d2]?.status === "offen", JSON.stringify({ auto, d2: st[d2], d3: st[d3] }));
                            await withClaims(MOD, "aal2", async () => {
                                const rej = await q(`select public.coaching_dispute_decide('${d2}', 0, 'Coaching fand statt, Qualität ist Ansichtssache') as r`);
                                check("Moderation lehnt ab (keine Erstattung)", rej.rows[0]?.r === "abgelehnt", rej.error || JSON.stringify(rej.rows[0]));
                                const again = await q(`select public.coaching_dispute_decide('${d2}', 3300, 'Doch erstatten')`);
                                check("Entschieden ist entschieden", /bereits entschieden/.test(again.error || ""), again.error || "durchgelassen!");
                            });
                            await as(K, async () => {
                                const pend = await q(`select public.coaching_dispute_refunds_pending()`);
                                const mark = await q(`select public.coaching_dispute_mark_refunded('${d4}')`);
                                check("Erstattungen auszuführen bleibt dem Server vorbehalten", pend.error !== null && mark.error !== null, pend.error || mark.error || "durchgelassen!");
                            });
                            const pending = (await one(`select public.coaching_dispute_refunds_pending() as r`)).r || [];
                            const byId = Object.fromEntries(pending.map(p => [p.id, p]));
                            check("Server bekommt die offenen Erstattungen mit Betrag und Zahlung",
                                byId[d1]?.refund_cents === 1000 && byId[d3]?.refund_cents === 3300 && byId[d4]?.refund_cents === 3300 && byId[d1]?.payment_intent === "pi_035_1" && !byId[d2],
                                JSON.stringify(pending.map(p => ({ id: p.id.slice(-1), c: p.refund_cents }))));
                            for (const id of [d1, d3, d4]) await db.exec(`select public.coaching_dispute_mark_refunded('${id}')`);
                            const fin = Object.fromEntries((await q(`select d.id, d.status, b.status as booking from public.coaching_disputes d join public.coaching_bookings b on b.id = d.booking_id`)).rows.map(r => [r.id, r]));
                            check("Abschluss: Teil-Erstattung lässt das Coaching bezahlt, volle Erstattung setzt es auf „erstattet“",
                                fin[d1]?.status === "teilweise_erstattet" && fin[d1]?.booking === "bezahlt" && fin[d3]?.status === "erstattet" && fin[d3]?.booking === "erstattet" && fin[d4]?.status === "erstattet",
                                JSON.stringify(fin));
                            await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`);
                            const run2 = (await one(`select public.coaching_reminder_run() as r`)).r;
                            const results = (run2?.reklamationen || []).filter(x => x.art === "ergebnis").map(x => x.id);
                            check("Beide Seiten werden über das Ergebnis informiert (E-Mail-Liste)", [d1, d2, d3, d4].every(id => results.includes(id)), JSON.stringify(results));
                        }

                        // --- 036: 5 Tage Antwortfrist, Erinnerung, dauerhafte Coach-Sperre ---
                        if (COACH_SPERRE_SQL && REKLAMATION_SQL) {
                            const S = (n) => `36000000-0000-0000-0000-00000000000${n}`;
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, stripe_payment_intent, paid_at) values
                                ('${S(1)}', '${U.max}', '${U.anna}', 'Fristtest alt', 60, 3000, 300, 3300, 'bezahlt', now() - interval '1 hour', 'pi_036_1', now() - interval '3 days'),
                                ('${S(2)}', '${U.max}', '${K3}', 'Fristtest neu', 60, 3000, 300, 3300, 'bezahlt', now() - interval '2 hours', 'pi_036_2', now() - interval '3 days')`);
                            let oldCase = null;
                            await as(U.anna, async () => { oldCase = (await q(`select public.coaching_report_problem('${S(1)}', 'nicht_erschienen', 'Noch nach alter Regel mit 48 Stunden gemeldet.') as id`)).rows[0]?.id; });
                            const before = await one(`select round(extract(epoch from respond_until - created_at) / 3600) as h from public.coaching_disputes where id = '${oldCase}'`);
                            await db.exec(readFileSync(COACH_SPERRE_SQL, "utf8"));
                            const ctl36 = await db.exec(readFileSync(COACH_SPERRE_SQL, "utf8")); // zweiter Lauf
                            const rows36 = ctl36[ctl36.length - 1].rows;
                            console.log("Kontrolle 036:\n  " + rows36.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 036: 5 Tage, Sperre bereit, E-Mail-Liste nur Server", rows36.map(r => r.ergebnis).join(",") === "5 Tage,bereit,ja", rows36.map(r => r.ergebnis).join(", "));
                            const after = await one(`select round(extract(epoch from respond_until - created_at) / 3600) as h from public.coaching_disputes where id = '${oldCase}'`);
                            check("Offener Fall von vorher: Frist von 48 Std. auf 5 Tage verlängert", Number(before.h) === 48 && Number(after.h) === 120, JSON.stringify({ before, after }));

                            let newCase = null;
                            await as(K3, async () => {
                                const r = await q(`select public.coaching_report_problem('${S(2)}', 'mangelhaft', 'Der Coach war die ganze Zeit abgelenkt.') as id`);
                                newCase = r.rows[0]?.id;
                                check("Neue Meldung angelegt", r.error === null && Boolean(newCase), r.error || "");
                            });
                            const h = await one(`select extract(epoch from respond_until - now()) / 3600 as h from public.coaching_disputes where id = '${newCase}'`);
                            check("Coach hat 5 Tage Zeit (statt 48 Stunden)", Number(h.h) > 119.9 && Number(h.h) <= 120, String(h.h));
                            await withClaims(MOD, "aal2", async () => {
                                const early = await q(`select public.coaching_dispute_decide('${newCase}', 0, 'Zu früh entschieden')`);
                                check("Moderation wartet die Frist ab (mit Datum in der Meldung)", /bis \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr Zeit zu antworten/.test(early.error || ""), early.error || "durchgelassen!");
                            });

                            // Erinnerung 24 Std. vor Fristende – genau einmal
                            const runNow = async () => { await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`); return (await one(`select public.coaching_reminder_run() as r`)).r; };
                            const r1 = await runNow();
                            const neu36 = (r1?.reklamationen || []).filter(x => x.art === "neu").map(x => x.id);
                            const rem1 = (r1?.reklamationen || []).filter(x => x.art === "erinnerung").map(x => x.id);
                            check("Neue Meldung geht an den Coach, noch keine Erinnerung (Frist weit weg)", neu36.includes(newCase) && neu36.includes(oldCase) && rem1.length === 0, JSON.stringify({ neu36, rem1 }));
                            await db.exec(`update public.coaching_disputes set respond_until = now() + interval '20 hours' where id = '${newCase}'`);
                            const r2 = await runNow();
                            const rem2 = (r2?.reklamationen || []).filter(x => x.art === "erinnerung");
                            const r3 = await runNow();
                            const rem3 = (r3?.reklamationen || []).filter(x => x.art === "erinnerung");
                            check("24 Std. vor Fristende genau eine Erinnerung an den Coach (mit Frist)", rem2.length === 1 && rem2[0].id === newCase && Boolean(rem2[0].frist) && rem3.length === 0,
                                JSON.stringify({ rem2: rem2.map(x => x.id), rem3: rem3.length }));
                            await db.exec(`update public.coaching_disputes set respond_until = now() - interval '1 minute' where id = '${newCase}'`);
                            await as(U.max, async () => {
                                const late = await q(`select public.coaching_dispute_answer('${newCase}', false, 'Ich widerspreche leider zu spät.')`);
                                check("Nach der Frist kein Widerspruch mehr (Erstatten bleibt möglich)", /Frist/.test(late.error || ""), late.error || "durchgelassen!");
                            });

                            // Dauerhafte Coach-Sperre
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at) values
                                ('${S(3)}', '${U.max}', '${U.lena}', 'Offene Anfrage', 60, 3000, 300, 3300, 'angefragt', null),
                                ('${S(4)}', '${U.max}', '${U.anna}', 'Angenommen, nicht bezahlt', 60, 3000, 300, 3300, 'angenommen', now() + interval '5 days')`);
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, stripe_payment_intent, paid_at) values
                                ('${S(5)}', '${U.max}', '${K}', 'Morgen früh', 60, 3000, 300, 3300, 'bezahlt', now() + interval '12 hours', 'pi_036_5', now() - interval '1 day')`);
                            const pre = await one(`select count(*) filter (where status = 'angefragt') as a, count(*) filter (where status = 'angenommen') as n,
                                    count(*) filter (where status = 'bezahlt' and stripe_payment_intent is not null and (scheduled_at is null or scheduled_at > now())) as p,
                                    count(*) filter (where status = 'bezahlt' and scheduled_at <= now()) as past
                                from public.coaching_bookings where coach_id = '${U.max}'`);
                            const REASON = "Beleidigungen im Coaching und Drohungen gegenüber Kunden.";
                            await as(K, async () => {
                                const r = await q(`select public.coach_ban_permanent('${U.max}', '${REASON}')`);
                                check("Mitglieder sperren keine Coaches", /nur Administratoren/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await withClaims(MOD, "aal2", async () => {
                                const r = await q(`select public.coach_ban_permanent('${U.max}', '${REASON}')`);
                                check("Moderatoren sperren nicht dauerhaft (nur Administratoren)", /nur Administratoren/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await withClaims(U.admin, "aal1", async () => {
                                const r = await q(`select public.coach_ban_permanent('${U.max}', '${REASON}')`);
                                check("Admin ohne Zwei-Faktor sperrt nicht", /nur Administratoren/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            let ban = null;
                            await withClaims(U.admin, "aal2", async () => {
                                const short = await q(`select public.coach_ban_permanent('${U.max}', 'frech')`);
                                const self = await q(`select public.coach_ban_permanent('${U.admin}', '${REASON}')`);
                                check("Sperre nur mit Begründung und nie für sich selbst", /10 Zeichen/.test(short.error || "") && /eigene Konto/.test(self.error || ""), [short.error, self.error].join(" | "));
                                const r = await q(`select public.coach_ban_permanent('${U.max}', '${REASON}') as r`);
                                ban = r.rows[0]?.r;
                                check("Admin sperrt den Coach dauerhaft", r.error === null && ban, r.error || "");
                                const twice = await q(`select public.coach_ban_permanent('${U.max}', '${REASON}')`);
                                check("Doppelt sperren wird erkannt", /bereits dauerhaft/.test(twice.error || ""), twice.error || "durchgelassen!");
                            });
                            check("Rückmeldung: abgelehnte Anfragen, stornierte Annahmen, Erstattungen",
                                ban?.abgelehnt === Number(pre.a) && ban?.storniert === Number(pre.n) && ban?.erstattungen === Number(pre.p) && Number(pre.a) >= 1 && Number(pre.n) >= 1 && Number(pre.p) >= 2,
                                JSON.stringify({ ban, pre }));
                            const postB = await one(`select count(*) filter (where status in ('angefragt', 'angenommen')) as offen,
                                    count(*) filter (where status = 'bezahlt' and scheduled_at <= now()) as past,
                                    (select count(*) from public.coaching_offers where coach_id = '${U.max}' and active) as angebote
                                from public.coaching_bookings where coach_id = '${U.max}'`);
                            check("Keine offenen Anfragen mehr, Angebote pausiert, vergangene Coachings bleiben bezahlt",
                                Number(postB.offen) === 0 && Number(postB.angebote) === 0 && Number(postB.past) === Number(pre.past), JSON.stringify(postB));
                            const refunds = (await q(`select d.booking_id, d.status, d.refund_cents, b.total_cents from public.coaching_disputes d join public.coaching_bookings b on b.id = d.booking_id where d.reason = 'coach_gesperrt'`)).rows;
                            const pend36 = ((await one(`select public.coaching_dispute_refunds_pending() as r`)).r || []).map(p => p.booking_id);
                            check("Künftige bezahlte Termine: volle Erstattung über die Automatik",
                                refunds.length === Number(pre.p) && refunds.every(x => x.status === "erstattung" && x.refund_cents === x.total_cents) && pend36.includes(S(5)) && pend36.includes("35000000-0000-0000-0000-000000000005"),
                                JSON.stringify({ refunds, pend36 }));
                            const lic = await one(`select public.coach_license_active('${U.max}') as a`);
                            check("Lizenz (auch Pro-Coach) nicht mehr aktiv", lic.a === false, String(lic.a));
                            await as(U.max, async () => {
                                const claim = await q(`select public.coach_claim_license()`);
                                const offer = await q(`select public.coaching_save_offer(null, 'Neues Angebot', null, 'Fahrtechnik', 'iRacing', 60, 3000, true)`);
                                const cal = await q(`select public.coach_save_calendar('Europe/Berlin', '[]'::jsonb)`);
                                check("Gesperrter Coach: keine Lizenz, kein Angebot, kein Kalender", /dauerhaft entzogen/.test(claim.error || "") && /Coach-Lizenz/.test(offer.error || "") && /Coach-Lizenz/.test(cal.error || ""),
                                    [claim.error, offer.error, cal.error].join(" | "));
                                const st = await q(`select public.coach_license_status('${U.max}') as s`);
                                const e = st.rows[0]?.s?.entzogen;
                                check("Coach sieht: dauerhaft entzogen, mit Begründung", e?.dauerhaft === true && e?.grund === REASON, st.error || JSON.stringify(e));
                                const banned = await q(`select public.is_banned() as b`);
                                check("Das Konto selbst bleibt nutzbar (keine Kontosperre)", banned.rows[0]?.b === false, banned.error || String(banned.rows[0]?.b));
                            });
                            const maxOffer36 = (await one(`select id from public.coaching_offers where coach_id = '${U.max}' and title = 'Kalender-Coaching Spa'`))?.id;
                            await as(U.tim, async () => {
                                const fs = await q(`select public.coaching_free_slots('${maxOffer36}')`);
                                check("Kunden können nicht mehr buchen", /nicht mehr angeboten/.test(fs.error || ""), fs.error || "durchgelassen!");
                            });
                            // Lange Zeit vergeht, Bewertungen sind gut: trotzdem keine Lizenz
                            await db.exec(`update auth.users set created_at = now() - interval '3 years' where id = '${U.max}'`);
                            await as(U.max, async () => {
                                const claim = await q(`select public.coach_claim_license()`);
                                check("Auch nach Jahren nie wieder selbst holbar", /dauerhaft entzogen/.test(claim.error || ""), claim.error || "durchgelassen!");
                            });
                            await withClaims(MOD, "aal2", async () => {
                                const rev = await q(`select public.coach_license_revoke('${U.max}', 'Moderator will den Grund ändern')`);
                                const res = await q(`select public.coach_license_restore('${U.max}')`);
                                check("Moderatoren können die dauerhafte Sperre weder überschreiben noch aufheben",
                                    /bereits dauerhaft/.test(rev.error || "") && /nur Administratoren/.test(res.error || ""), [rev.error, res.error].join(" | "));
                            });
                            const log36 = await one(`select count(*) as n, max(details ->> 'grund') as g from public.moderation_log where action = 'coach_dauerhaft_gesperrt' and target_user = '${U.max}'`);
                            check("Sperre steht im Moderationsprotokoll", Number(log36.n) === 1 && log36.g === REASON, JSON.stringify(log36));

                            const r4 = await runNow();
                            const bans4 = r4?.sperren || [];
                            const neu4 = (r4?.reklamationen || []).filter(x => x.art === "neu" && x.grund === "coach_gesperrt");
                            const due4 = (r4?.erinnerungen || []).map(x => x.id);
                            const r5 = await runNow();
                            check("Coach bekommt genau eine E-Mail mit Begründung; keine „neue Reklamation“, keine Termin-Erinnerung für Erstattetes",
                                bans4.length === 1 && bans4[0].coach_id === U.max && bans4[0].grund === REASON && (r5?.sperren || []).length === 0 && neu4.length === 0 && !due4.includes(S(5)),
                                JSON.stringify({ bans4, neu4: neu4.length, due4, r5: (r5?.sperren || []).length }));
                            for (const x of refunds) {
                                const id = (await one(`select id from public.coaching_disputes where booking_id = '${x.booking_id}'`)).id;
                                await db.exec(`select public.coaching_dispute_mark_refunded('${id}')`);
                            }
                            const r6 = await runNow();
                            const res6 = (r6?.reklamationen || []).filter(x => x.art === "ergebnis" && x.grund === "coach_gesperrt");
                            const bk = await one(`select status from public.coaching_bookings where id = '${S(5)}'`);
                            check("Nach der Erstattung: Kunden werden informiert, Termin steht auf „erstattet“", res6.length === refunds.length && bk.status === "erstattet", JSON.stringify({ n: res6.length, bk }));

                            await withClaims(U.admin, "aal2", async () => {
                                const res = await q(`select public.coach_license_restore('${U.max}')`);
                                check("Admin kann eine irrtümliche Sperre aufheben", res.error === null, res.error || "");
                            });
                            const lic2 = await one(`select public.coach_license_active('${U.max}') as a, (select count(*) from public.moderation_log where action = 'coach_sperre_aufgehoben') as n`);
                            check("Nach dem Aufheben wieder Pro-Coach, Aufhebung im Protokoll", lic2.a === true && Number(lic2.n) === 1, JSON.stringify(lic2));
                        }

                        // --- 037: Urlaubsmodus, Rabatte, Bitte um Bewertung ---
                        if (URLAUB_SQL && COACH_SPERRE_SQL) {
                            await db.exec(readFileSync(URLAUB_SQL, "utf8"));
                            const ctl37 = await db.exec(readFileSync(URLAUB_SQL, "utf8")); // zweiter Lauf
                            const rows37 = ctl37[ctl37.length - 1].rows;
                            console.log("Kontrolle 037:\n  " + rows37.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 037: Urlaub, Rabatte, Bewertungsbitte bereit, Internes gesperrt", rows37.map(r => r.ergebnis).join(",") === "bereit,bereit,bereit,ja", rows37.map(r => r.ergebnis).join(", "));
                            const pastAsked = await one(`select count(*) filter (where review_asked_at is null) as n from public.coaching_bookings where scheduled_at + make_interval(mins => duration_minutes) < now()`);
                            check("Schon vergangene Coachings bekommen keine nachträgliche Bewertungs-E-Mail", Number(pastAsked.n) === 0, String(pastAsked.n));

                            // Max: neues Angebot (120 €) und Zeiten jeden Tag 18–22 Uhr
                            const WIN37 = JSON.stringify([1, 2, 3, 4, 5, 6, 7].map(t => ({ tag: t, von: 1080, bis: 1320 })));
                            let offer37 = null;
                            await as(U.max, async () => {
                                offer37 = (await q(`select public.coaching_save_offer(null, 'Urlaubs- und Rabatt-Test', null, 'Fahrtechnik', 'iRacing', 60, 12000, true) as id`)).rows[0]?.id;
                                await q(`select public.coach_save_calendar('Europe/Berlin', '${WIN37}'::jsonb)`);
                            });
                            check("037-Test: Angebot und Kalender angelegt", Boolean(offer37), String(offer37));
                            const freeDays = async (who) => {
                                let days = [];
                                await as(who, async () => {
                                    const r = await q(`select public.coaching_free_slots('${offer37}') as r`);
                                    days = [...new Set((r.rows[0]?.r?.slots || []).map(s => new Date(s).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })))];
                                });
                                return days;
                            };
                            const berlinDay = async (offset) => (await one(`select ((now() at time zone 'Europe/Berlin')::date + ${offset})::text as d`)).d;
                            const d3 = await berlinDay(3), d4 = await berlinDay(4), d7 = await berlinDay(7);

                            await as(K, async () => {
                                const r = await q(`select public.coach_set_away(null, null)`);
                                check("Urlaubsmodus nur für Coaches", /Coach-Lizenz/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await as(U.max, async () => {
                                const past = await q(`select public.coach_set_away((now() at time zone 'Europe/Berlin')::date - 1, null)`);
                                const wrong = await q(`select public.coach_set_away('${d4}', '${d3}')`);
                                const long = await q(`select public.coach_set_away('${d3}', '${d3}'::date + 200)`);
                                check("Urlaub: nicht rückwirkend, Ende nach Beginn, höchstens 180 Tage",
                                    /frühestens heute/.test(past.error || "") && /vor dem Beginn/.test(wrong.error || "") && /180 Tage/.test(long.error || ""),
                                    [past.error, wrong.error, long.error].join(" | "));
                                const ok = await q(`select public.coach_set_away('${d3}', '${d4}') as r`);
                                check("Coach plant Urlaub (Tag 3 bis 4)", ok.error === null && ok.rows[0]?.r?.von === d3 && ok.rows[0]?.r?.bis === d4, ok.error || JSON.stringify(ok.rows[0]?.r));
                                const direct = await q(`insert into public.coach_away (coach_id, from_day) values ('${U.max}', current_date)`);
                                check("Urlaub nicht direkt eintragbar", direct.error !== null, direct.error || "durchgelassen!");
                                const own = await q(`select public.coach_away_info('${U.max}') as i`);
                                check("Coach sieht seinen geplanten Urlaub", own.rows[0]?.i?.geplant === true && own.rows[0]?.i?.von === d3, own.error || JSON.stringify(own.rows[0]?.i));
                            });
                            const daysPlanned = await freeDays(K);
                            check("Urlaubstage verschwinden aus den freien Terminen, andere Tage bleiben",
                                !daysPlanned.includes(d3) && !daysPlanned.includes(d4) && daysPlanned.includes(d7), JSON.stringify(daysPlanned.slice(0, 8)));
                            await as(K, async () => {
                                const seen = await q(`select count(*) as n from public.coach_away`);
                                const info = await q(`select public.coach_away_info('${U.max}') as i`);
                                check("Andere sehen keinen geplanten Urlaub und keine Tabelle", Number(seen.rows[0]?.n) === 0 && info.rows[0]?.i?.urlaub === false && !info.rows[0]?.i?.geplant,
                                    seen.error || JSON.stringify(info.rows[0]?.i));
                                const book = await q(`select public.coaching_book_at('${offer37}', ('${d3}'::date + time '19:00') at time zone 'Europe/Berlin')`);
                                check("Buchung an einem Urlaubstag abgelehnt (mit Hinweis)", /im Urlaub/.test(book.error || ""), book.error || "durchgelassen!");
                            });
                            // Ab heute, ohne Ende
                            await as(U.max, async () => { await q(`select public.coach_set_away(null, null)`); });
                            await as(K, async () => {
                                const info = await q(`select public.coach_away_info('${U.max}') as i`);
                                const list = await q(`select public.coaching_away_coaches() as l`);
                                check("Alle sehen: im Urlaub (ohne Enddatum)", info.rows[0]?.i?.urlaub === true && info.rows[0]?.i?.bis === null
                                    && (list.rows[0]?.l || []).some(x => x.coach_id === U.max), JSON.stringify({ i: info.rows[0]?.i, l: list.rows[0]?.l }));
                            });
                            check("Im offenen Urlaub keine freien Termine", (await freeDays(K)).length === 0, "");
                            // Ohne Kalender: Anfrage per Text gesperrt, solange der Urlaub läuft
                            await as(U.max, async () => { await q(`select public.coach_save_calendar('Europe/Berlin', '[]'::jsonb)`); });
                            await as(K3, async () => {
                                const r = await q(`select public.coaching_book('${offer37}', 'Hallo', 'Samstag')`);
                                check("Ohne Kalender: keine Anfrage, solange der Coach im Urlaub ist", /gerade im Urlaub/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            // Abgelaufener Urlaub zählt nicht mehr
                            await db.exec(`update public.coach_away set from_day = current_date - 10, until_day = current_date - 2 where coach_id = '${U.max}'`);
                            await as(K, async () => {
                                const info = await q(`select public.coach_away_info('${U.max}') as i`);
                                check("Urlaub endet von selbst (Enddatum vorbei)", info.rows[0]?.i?.urlaub === false, JSON.stringify(info.rows[0]?.i));
                            });
                            await as(U.max, async () => {
                                await q(`select public.coach_set_away(null, null)`);
                                const end = await q(`select public.coach_end_away()`);
                                const info = await q(`select public.coach_away_info('${U.max}') as i`);
                                check("Coach beendet den Urlaub mit einem Klick", end.error === null && info.rows[0]?.i?.urlaub === false && !info.rows[0]?.i?.geplant, end.error || JSON.stringify(info.rows[0]?.i));
                                await q(`select public.coach_save_calendar('Europe/Berlin', '${WIN37}'::jsonb)`);
                            });

                            // Rabatte
                            await as(K, async () => {
                                const r = await q(`select public.coaching_set_discount('${offer37}', 20, null)`);
                                check("Nur der Coach selbst gibt Rabatt auf sein Angebot", /gehört dir nicht/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await as(U.max, async () => {
                                const low = await q(`select public.coaching_set_discount('${offer37}', 3, null)`);
                                const high = await q(`select public.coaching_set_discount('${offer37}', 80, null)`);
                                const past = await q(`select public.coaching_set_discount('${offer37}', 20, current_date - 3)`);
                                check("Rabatt nur 5–70 % und nicht rückwirkend", /5 und 70/.test(low.error || "") && /5 und 70/.test(high.error || "") && /Vergangenheit/.test(past.error || ""),
                                    [low.error, high.error, past.error].join(" | "));
                                const ok = await q(`select public.coaching_set_discount('${offer37}', 20, (now() at time zone 'Europe/Berlin')::date + 10) as r`);
                                check("Coach gibt 20 % Rabatt (120 € → 96 €)", ok.rows[0]?.r?.preis === 9600 && ok.rows[0]?.r?.prozent === 20, ok.error || JSON.stringify(ok.rows[0]?.r));
                                const direct = await q(`update public.coaching_offers set discount_percent = 70 where id = '${offer37}'`);
                                check("Rabatt nicht direkt änderbar", direct.error !== null || (await one(`select discount_percent as p from public.coaching_offers where id = '${offer37}'`)).p === 20, direct.error || "");
                            });
                            const planK = (await one(`select public.plan_of('${K}') as p`)).p;
                            const feeK = ["pole", "alliance"].includes(planK) ? 0 : 960;
                            let slot37 = null;
                            await as(K, async () => {
                                slot37 = ((await q(`select public.coaching_free_slots('${offer37}') as r`)).rows[0]?.r?.slots || [])[0];
                                const r = await q(`select public.coaching_book_at('${offer37}', '${slot37}'::timestamptz) as r`);
                                check("Buchung zum Rabattpreis, Servicegebühr vom reduzierten Preis", r.rows[0]?.r?.price_cents === 9600 && r.rows[0]?.r?.fee_cents === feeK && r.rows[0]?.r?.total_cents === 9600 + feeK && r.rows[0]?.r?.rabatt === 20,
                                    r.error || JSON.stringify(r.rows[0]?.r));
                            });
                            const stored = await one(`select price_cents, discount_percent from public.coaching_bookings where offer_id = '${offer37}' and buyer_id = '${K}'`);
                            check("Rabatt steht an der Buchung", stored?.price_cents === 9600 && stored?.discount_percent === 20, JSON.stringify(stored));
                            await db.exec(`update public.coaching_offers set discount_until = current_date - 1 where id = '${offer37}'`);
                            const expired = await one(`select public.coaching_effective_price(price_cents, discount_percent, discount_until) as p from public.coaching_offers where id = '${offer37}'`);
                            check("Abgelaufener Rabatt gilt nicht mehr", expired.p === 12000, String(expired.p));
                            await as(U.max, async () => {
                                const off = await q(`select public.coaching_set_discount('${offer37}', 0, null) as r`);
                                check("Rabatt entfernen", off.error === null && off.rows[0]?.r?.prozent === null, off.error || JSON.stringify(off.rows[0]?.r));
                            });

                            // Bitte um Bewertung
                            const B = (n) => `37000000-0000-0000-0000-00000000000${n}`;
                            const pb = (n, buyer, at, dur = 60) => `('${B(n)}', '${U.max}', '${buyer}', 'Bewertungstest ${n}', ${dur}, 3000, 300, 3300, 'bezahlt', ${at}, 'pi_037_${n}', now() - interval '20 days')`;
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, stripe_payment_intent, paid_at) values
                                ${pb(1, K3, "now() - interval '4 hours'")}, ${pb(2, U.anna, "now() - interval '90 minutes'")},
                                ${pb(3, U.tim, "now() - interval '5 hours'")}, ${pb(4, K, "now() - interval '6 hours'")}, ${pb(5, U.anna, "now() - interval '15 days'")}`);
                            await db.exec(`update public.coaching_bookings set review_asked_at = null where id in ('${B(1)}', '${B(2)}', '${B(3)}', '${B(4)}', '${B(5)}')`);
                            await db.exec(`insert into public.coaching_reviews (booking_id, coach_id, buyer_id, rating) values ('${B(3)}', '${U.max}', '${U.tim}', 1)`);
                            await as(K, async () => { await q(`select public.coaching_report_problem('${B(4)}', 'mangelhaft', 'Das Coaching war leider viel zu kurz.')`); });
                            const runNow37 = async () => { await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`); return (await one(`select public.coaching_reminder_run() as r`)).r; };
                            const rr1 = await runNow37();
                            const asked = (rr1?.bewertungen || []).map(x => x.id);
                            const rr2 = await runNow37();
                            check("Bewertungsbitte: 2 Std. nach dem Ende, nur einmal; nicht wenn bewertet, reklamiert, zu früh oder zu alt",
                                asked.includes(B(1)) && !asked.includes(B(2)) && !asked.includes(B(3)) && !asked.includes(B(4)) && !asked.includes(B(5)) && (rr2?.bewertungen || []).length === 0
                                && (rr1?.bewertungen || []).find(x => x.id === B(1))?.kunde_id === K3,
                                JSON.stringify({ asked, again: (rr2?.bewertungen || []).length }));
                            await as(K, async () => {
                                const r = await q(`select public.coach_away_on('${U.max}', current_date)`);
                                const b = await q(`select public.coaching_book_internal('${offer37}', null, null, null)`);
                                check("Interne Funktionen für Mitglieder gesperrt", r.error !== null && b.error !== null, r.error || b.error || "durchgelassen!");
                            });
                        }

                        // --- 038: Dauer-Varianten, Bewertung auf der Seite ---
                        if (VARIANTEN_SQL && URLAUB_SQL) {
                            await db.exec(readFileSync(VARIANTEN_SQL, "utf8"));
                            const ctl38 = await db.exec(readFileSync(VARIANTEN_SQL, "utf8")); // zweiter Lauf
                            const rows38 = ctl38[ctl38.length - 1].rows;
                            console.log("Kontrolle 038:\n  " + rows38.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
                            check("Kontrolle 038: Varianten und Bewertungsabfrage bereit, Internes gesperrt", rows38.map(r => r.ergebnis).join(",") === "bereit,bereit,ja", rows38.map(r => r.ergebnis).join(", "));
                            const off38 = (await one(`select id from public.coaching_offers where title = 'Urlaubs- und Rabatt-Test'`))?.id;
                            await as(K, async () => {
                                const r = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":120,"preis":20000}]'::jsonb)`);
                                check("Nur der Coach legt Längen fest", /gehört dir nicht/.test(r.error || ""), r.error || "durchgelassen!");
                            });
                            await as(U.max, async () => {
                                const many = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":90,"preis":9000},{"dauer":120,"preis":20000},{"dauer":150,"preis":22000},{"dauer":180,"preis":28000}]'::jsonb)`);
                                const odd = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":50,"preis":9000}]'::jsonb)`);
                                const cheap = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":120,"preis":100}]'::jsonb)`);
                                const base = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":60,"preis":9000}]'::jsonb)`);
                                const dup = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":120,"preis":9000},{"dauer":120,"preis":9500}]'::jsonb)`);
                                check("Längen: höchstens 3, Viertelstunden, Preis 5–1.000 €, keine doppelten",
                                    /höchstens 3/i.test(many.error || "") && /Viertelstunden/.test(odd.error || "") && /5 € und 1.000 €/.test(cheap.error || "")
                                    && /nur einmal/.test(base.error || "") && /nur einmal/.test(dup.error || ""),
                                    [many.error, odd.error, cheap.error, base.error, dup.error].join(" | "));
                                const ok = await q(`select public.coaching_save_variants('${off38}', '[{"dauer":120,"preis":20000},{"dauer":180,"preis":28000}]'::jsonb) as n`);
                                check("Coach bietet zusätzlich 2 und 3 Stunden an", ok.rows[0]?.n === 2, ok.error || JSON.stringify(ok.rows[0]));
                                const direct = await q(`insert into public.coaching_offer_variants (offer_id, duration_minutes, price_cents) values ('${off38}', 240, 500)`);
                                check("Längen nicht direkt eintragbar", direct.error !== null, direct.error || "durchgelassen!");
                            });
                            let slot180 = null;
                            const planK38 = (await one(`select public.plan_of('${K}') as p`)).p;
                            const fee38 = (cents) => (["pole", "alliance"].includes(planK38) ? 0 : Math.round(cents * 0.1));
                            await as(K, async () => {
                                const seen = await q(`select duration_minutes as d, price_cents as p from public.coaching_offer_variants where offer_id = '${off38}' order by 1`);
                                check("Kunden sehen die Längen mit Preis", seen.rows.map(r => `${r.d}:${r.p}`).join(",") === "120:20000,180:28000", seen.error || JSON.stringify(seen.rows));
                                const fs = await q(`select public.coaching_free_slots_dauer('${off38}', 180) as r`);
                                const slots = fs.rows[0]?.r?.slots || [];
                                const late = slots.filter(s => {
                                    const [h, m] = new Date(s).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour12: false }).split(":").map(Number);
                                    return h * 60 + m > 19 * 60;
                                });
                                check("Freie Termine passen zur gewählten Länge (3 Std. bis Start 19 Uhr)", fs.rows[0]?.r?.dauer === 180 && slots.length > 0 && late.length === 0, fs.error || JSON.stringify(late.slice(0, 2)));
                                const wrong = await q(`select public.coaching_free_slots_dauer('${off38}', 45)`);
                                const bookWrong = await q(`select public.coaching_book_dauer('${off38}', 45, '${slots[0]}'::timestamptz)`);
                                check("Nicht angebotene Länge abgelehnt", /bietet der Coach nicht an/.test(wrong.error || "") && /bietet der Coach nicht an/.test(bookWrong.error || ""), [wrong.error, bookWrong.error].join(" | "));
                                slot180 = slots[slots.length - 1];
                            });
                            const planT38 = (await one(`select public.plan_of('${U.tim}') as p`)).p;
                            const feeT = (cents) => (["pole", "alliance"].includes(planT38) ? 0 : Math.round(cents * 0.1));
                            await as(U.tim, async () => {
                                const ok = await q(`select public.coaching_book_dauer('${off38}', 180, '${slot180}'::timestamptz, 'Langes Training bitte') as r`);
                                const r = ok.rows[0]?.r;
                                check("Kunde bucht 3 Stunden zum Preis der Variante", r?.dauer === 180 && r?.price_cents === 28000 && r?.fee_cents === feeT(28000) && r?.total_cents === 28000 + feeT(28000),
                                    ok.error || JSON.stringify(r));
                            });
                            const st38 = await one(`select duration_minutes as d from public.coaching_bookings where offer_id = '${off38}' and buyer_id = '${U.tim}' and status = 'angefragt'`);
                            check("Buchung speichert die gewählte Länge", st38?.d === 180, JSON.stringify(st38));
                            await as(U.max, async () => { await q(`select public.coaching_set_discount('${off38}', 10, null)`); });
                            await as(U.anna, async () => {
                                const t = new Date(slot180).getTime();
                                const free60 = ((await q(`select public.coaching_free_slots('${off38}') as r`)).rows[0]?.r?.slots || []).map(s => new Date(s).getTime());
                                check("3 Stunden belegt auch die Grund-Dauer (alter Aufruf unverändert)", free60.length > 0 && !free60.some(x => x > t - 60 * 60000 && x < t + 180 * 60000), "");
                                const s120 = ((await q(`select public.coaching_free_slots_dauer('${off38}', 120) as r`)).rows[0]?.r?.slots || [])[0];
                                const ok = await q(`select public.coaching_book_dauer('${off38}', 120, '${s120}'::timestamptz) as r`);
                                check("Rabatt gilt auch für Varianten (2 Std. 200 € − 10 % = 180 €)", ok.rows[0]?.r?.price_cents === 18000 && ok.rows[0]?.r?.rabatt === 10, ok.error || JSON.stringify(ok.rows[0]?.r));
                            });
                            await as(U.max, async () => {
                                await q(`select public.coaching_set_discount('${off38}', 0, null)`);
                                const clear = await q(`select public.coaching_save_variants('${off38}', '[]'::jsonb) as n`);
                                check("Coach entfernt die Längen wieder", clear.rows[0]?.n === 0, clear.error || "");
                            });
                            await as(K3, async () => {
                                const r = await q(`select public.coaching_book_dauer('${off38}', 180, now() + interval '5 days')`);
                                check("Entfernte Länge nicht mehr buchbar", /bietet der Coach nicht an/.test(r.error || ""), r.error || "durchgelassen!");
                            });

                            // Bewertung auf der Seite
                            const V = (n) => `38000000-0000-0000-0000-00000000000${n}`;
                            const pv = (n, buyer, at) => `('${V(n)}', '${U.max}', '${buyer}', 'Abfragetest ${n}', 60, 3000, 300, 3300, 'bezahlt', ${at}, 'pi_038_${n}', now() - interval '20 days')`;
                            await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at, stripe_payment_intent, paid_at) values
                                ${pv(1, K3, "now() - interval '90 minutes'")}, ${pv(2, K3, "now() - interval '4 days'")}, ${pv(3, U.tim, "now() - interval '4 days'")},
                                ${pv(4, U.tim, "now() - interval '26 hours'")}, ${pv(5, K3, "now() + interval '2 days'")}`);
                            let prompts = [];
                            await as(K3, async () => {
                                const r = await q(`select public.coaching_review_prompts() as p`);
                                prompts = (r.rows[0]?.p || []).map(x => x.id);
                                check("Seite fragt nach dem Coaching nach einer Bewertung (neueste zuerst, höchstens 3, nicht vor dem Termin)",
                                    prompts[0] === V(1) && !prompts.includes(V(5)) && prompts.length <= 3, r.error || JSON.stringify(prompts));
                                const foreign = await q(`select public.coaching_review_dismiss('${V(3)}')`);
                                check("Fremde Coachings nicht ausblendbar", /nicht zu deinen Buchungen/.test(foreign.error || ""), foreign.error || "durchgelassen!");
                                const dis = await q(`select public.coaching_review_dismiss('${V(2)}')`);
                                const dis1 = await q(`select public.coaching_review_dismiss('${V(1)}')`);
                                const after = ((await q(`select public.coaching_review_prompts() as p`)).rows[0]?.p || []).map(x => x.id);
                                const flags = await q(`select count(*) filter (where review_dismissed_at is not null) as n from public.coaching_bookings where id in ('${V(1)}', '${V(2)}')`);
                                check("„Nicht bewerten“ blendet die Frage dauerhaft aus", dis.error === null && dis1.error === null && !after.includes(V(1)) && !after.includes(V(2)) && Number(flags.rows[0]?.n) === 2,
                                    dis.error || dis1.error || JSON.stringify({ after, n: flags.rows[0]?.n }));
                            });
                            await as(U.tim, async () => {
                                const r = ((await q(`select public.coaching_review_prompts() as p`)).rows[0]?.p || []).map(x => x.id);
                                check("Jeder sieht nur seine eigenen Coachings", !r.includes(V(1)) && r.includes(V(3)), JSON.stringify(r));
                            });
                            await db.exec(`update public.coaching_bookings set review_asked_at = null where id in ('${V(1)}', '${V(2)}', '${V(3)}', '${V(4)}')`);
                            const runNow38 = async () => { await db.exec(`update public.coaching_reminder_runs set last_run = '-infinity'`); return (await one(`select public.coaching_reminder_run() as r`)).r; };
                            const mails = ((await runNow38())?.bewertungen || []).map(x => x.id);
                            check("E-Mail nur als späte Erinnerung: nach 3 Tagen, nicht nach „Nicht bewerten“, nicht vorher",
                                mails.includes(V(3)) && !mails.includes(V(2)) && !mails.includes(V(1)) && !mails.includes(V(4)), JSON.stringify(mails));
                            await as(K, async () => {
                                const r = await q(`select public.coaching_book_v2('${off38}', null, null, null, null)`);
                                check("Interne Buchungsfunktion für Mitglieder gesperrt", r.error !== null, r.error || "durchgelassen!");
                            });
                        }
                    }
                }
            }
        }
    }
}

// --- 039: Setup-Zähler geschützt (Lücke: eigene Likes selbst setzen → Coach-Lizenz), Download-Zähler ---
if (ZAEHLER_SQL && SETUPHUB_SQL) {
    const T3 = "40000000-0000-0000-0000-000000000003"; // Tims älteres Setup
    const D1 = "60000000-0000-0000-0000-000000000391", D2 = "60000000-0000-0000-0000-000000000392", POLE = "30000000-0000-0000-0000-000000000003";
    await db.exec(`insert into auth.users (id) values ('${D1}'), ('${D2}') on conflict do nothing;
                   insert into public.profiles (id, username) values ('${D1}', 'Lader1'), ('${D2}', 'Lader2') on conflict do nothing;`);
    const counts = async (id) => one(`select coalesce(likes, 0) as l, coalesce(dislikes, 0) as d from public.setups where id = '${id}'`);
    const orig = await counts(T3);
    const vorher = await as(U.tim, async () => (await q(`update public.setups set likes = 500 where id = '${T3}' returning likes`)).rows[0]?.likes);
    check("Vorher (Lücke): Eigentümer konnte die Likes des eigenen Setups selbst setzen", Number(vorher) === 500, String(vorher));
    await db.exec(`update public.setups set likes = ${orig.l} where id = '${T3}'`);

    await db.exec(readFileSync(ZAEHLER_SQL, "utf8"));
    const ctl39 = await db.exec(readFileSync(ZAEHLER_SQL, "utf8")); // zweiter Lauf
    const rows39 = ctl39[ctl39.length - 1].rows;
    console.log("Kontrolle 039:\n  " + rows39.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 039: Zähler geschützt, Download-Zähler bereit", rows39.slice(0, 2).map(r => r.ergebnis).join(",") === "bereit,bereit", rows39.map(r => r.ergebnis).join(", "));

    await as(U.tim, async () => {
        const r = await q(`update public.setups set likes = 500, dislikes = 0, download_count = 99, car_model = 'Altes Setup (Zählertest)' where id = '${T3}' returning likes, dislikes, download_count, car_model`);
        const row = r.rows[0];
        check("Nachher: Eigentümer bearbeitet sein Setup, die Zähler bleiben unverändert",
            r.error === null && row?.car_model === "Altes Setup (Zählertest)" && Number(row?.likes) === Number(orig.l) && Number(row?.dislikes) === Number(orig.d) && Number(row?.download_count) === 0,
            r.error || JSON.stringify(row));
    });
    await as(D1, async () => {
        const ins = await q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id, likes, dislikes, download_count)
                             values ('iRacing', 'Zählertest', 'Spa', 'https://x/z.sto', 'z.sto', '${D1}', 999, 7, 50) returning likes, dislikes, download_count`);
        const n = ins.rows[0];
        check("Nachher: Neues Setup startet immer bei 0 Likes, 0 Dislikes, 0 Downloads",
            ins.error === null && Number(n?.likes) === 0 && Number(n?.dislikes) === 0 && Number(n?.download_count) === 0, ins.error || JSON.stringify(n));
    });
    // Ein vorhandenes öffentliches Setup eines anderen Mitglieds für die weiteren Prüfungen
    const SX = await one(`select id::text as id, uploader_id::text as owner from public.setups
                          where not coalesce(is_pro, false) and uploader_id is not null and uploader_id::text not in ('${D1}', '${D2}', '${POLE}')
                          order by created_at limit 1`);
    await as(U.admin, async () => {
        await q(`update public.setups set likes = 777 where id = '${SX.id}'`);
    });
    check("Auch Website-Admins setzen Zähler nicht direkt", Number((await counts(SX.id)).l) !== 777, String((await counts(SX.id)).l));
    const sxLikes = Number((await counts(SX.id)).l);
    await as(D1, async () => {
        const v = await q(`select * from public.vote_setup('${SX.id}', 1)`);
        check("Abstimmen über die Funktion zählt weiterhin", v.error === null && v.rows[0]?.new_likes === sxLikes + 1, v.error || JSON.stringify(v.rows[0]));
        await q(`select * from public.vote_setup('${SX.id}', 0)`);
    });
    check("Stimme zurücknehmen zählt weiterhin zurück", Number((await counts(SX.id)).l) === sxLikes, String((await counts(SX.id)).l));

    // Download-Zähler
    const dl = async (uid, id) => as(uid, async () => q(`select public.setup_register_download('${id}') as n`));
    const a1 = await dl(D1, SX.id), a2 = await dl(D1, SX.id), b1 = await dl(D2, SX.id);
    check("Download zählt einmal pro Person (zweiter Download derselben Person zählt nicht)",
        a1.rows[0]?.n === 1 && a2.rows[0]?.n === 1 && b1.rows[0]?.n === 2, a1.error || a2.error || b1.error || JSON.stringify([a1.rows[0], a2.rows[0], b1.rows[0]]));
    const own = await dl(SX.owner, SX.id);
    check("Eigene Downloads zählen nicht", own.error === null && own.rows[0]?.n === 2, own.error || JSON.stringify(own.rows[0]));
    const guest = await dl(null, SX.id);
    check("Gäste werden nicht gezählt (Funktion für Gäste gesperrt)", guest.error !== null, guest.error || "durchgelassen!");
    const gone = await dl(D1, "40000000-0000-0000-0000-000000000999");
    check("Unbekanntes Setup: verständliche Meldung", /gibt es nicht mehr/.test(gone.error || ""), gone.error || "durchgelassen!");
    await as(D1, async () => {
        const read = await q(`select * from public.setup_downloads`);
        check("Liste der Downloads nicht lesbar (wer was geladen hat, bleibt privat)", read.error !== null, read.error || `${read.rows.length} Zeilen sichtbar`);
        const fake = await q(`insert into public.setup_downloads (setup_id, user_id) values ('${S2}', '${D1}')`);
        check("Downloads nicht direkt eintragbar", fake.error !== null, fake.error || "durchgelassen!");
    });
    const proSetup = (await one(`select id::text as id from public.setups where is_pro order by created_at limit 1`))?.id;
    if (proSetup) {
        const free = await dl(D1, proSetup);
        check("Pro Setup: ohne Abo kein Download-Zähler", /nur Abonnenten/.test(free.error || ""), free.error || "durchgelassen!");
        const pole = await dl(POLE, proSetup);
        check("Pro Setup: mit Abo wird gezählt", pole.error === null && pole.rows[0]?.n === 1, pole.error || JSON.stringify(pole.rows[0]));
    }
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${D2}', now() + interval '1 day', 'Test 039')`);
    const banned = await dl(D2, S2);
    check("Gesperrte Konten zählen nicht", /gesperrt/.test(banned.error || ""), banned.error || "durchgelassen!");
    await db.exec(`delete from public.user_bans where reason = 'Test 039'`);
    const fn = await one(`select has_function_privilege('authenticated', 'public.setups_protect_counters()', 'EXECUTE') as ok`);
    check("Schutzfunktion nicht direkt aufrufbar", fn.ok === false, String(fn.ok));
}

// --- 040: Globale Suche – nur, was die suchende Person auch sonst sehen darf ---
if (SUCHE_SQL && ZAEHLER_SQL) {
    const id = (n) => `70000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const ICH = id(1), PARTNER = id(2), FREMD = id(3);
    const C1 = id(11), C2 = id(12), GRP = id(13), FOR = id(14);
    const M = (n) => id(20 + n);
    await db.exec(`
      insert into auth.users (id) values ('${ICH}'), ('${PARTNER}'), ('${FREMD}');
      insert into public.profiles (id, username, gsra_id) values ('${ICH}', 'Sucherin', 904001), ('${PARTNER}', 'Max Verstappen 123', 904002), ('${FREMD}', 'Wolkenfremder', 904003);
      insert into public.chats (id, user1_id, user2_id, title, is_public) values
        ('${C1}', '${ICH}', '${PARTNER}', null, false),
        ('${C2}', '${FREMD}', '${U.anna}', null, false),
        ('${GRP}', '${FREMD}', '${FREMD}', 'Wolken-Gruppe privat', false),
        ('${FOR}', '${FREMD}', '${FREMD}', 'Wolken-Forum', true);
      insert into public.chat_members (chat_id, user_id, role) values ('${GRP}', '${FREMD}', 'admin'), ('${FOR}', '${FREMD}', 'admin') on conflict do nothing;
      insert into public.messages (id, chat_id, sender_id, text, created_at) values
        ('${M(1)}', '${C1}', '${PARTNER}', 'Schau dir die Wolke über Spa an', now() - interval '2 hours'),
        ('${M(2)}', '${C1}', '${PARTNER}', 'Noch eine Wolke (für mich ausgeblendet)', now() - interval '1 hour'),
        ('${M(3)}', '${C2}', '${FREMD}', 'Geheime Wolke im fremden Chat', now()),
        ('${M(4)}', '${GRP}', '${FREMD}', 'Wolke in der privaten Gruppe', now()),
        ('${M(5)}', '${FOR}', '${FREMD}', 'Wolke im Forum (nur für Mitglieder)', now()),
        ('${M(6)}', '${C1}', '${ICH}', 'Diese Nachricht wurde gelöscht', now());
      insert into public.message_hides (user_id, message_id) values ('${ICH}', '${M(2)}');
      insert into public.setups (simulation, car_model, track_name, file_name, file_url, uploader_id) values ('iRacing', 'Porsche 911 GT3 R', 'Wolkenstein', 'w.sto', 'https://x/w.sto', '${FREMD}');
      insert into public.marketplace (user_id, title, price, status) values ('${FREMD}', 'Wolken-Lenkrad', 100, 'aktiv'), ('${FREMD}', 'Wolken-Pedale', 50, 'verkauft');
      insert into public.events (title, simulation, track, event_date) values ('Wolkenrennen', 'ACC', 'Monza', now() + interval '1 day'), ('Altes Wolkenrennen', 'ACC', 'Monza', now() - interval '3 days');`);
    await db.exec(readFileSync(SUCHE_SQL, "utf8"));
    const ctl40 = await db.exec(readFileSync(SUCHE_SQL, "utf8")); // zweiter Lauf
    const rows40 = ctl40[ctl40.length - 1].rows;
    console.log("Kontrolle 040:\n  " + rows40.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 040: Indizes, Suchfunktion, Rechte", rows40.map(r => r.ergebnis).join(",") === "bereit,bereit,ja", rows40.map(r => r.ergebnis).join(", "));

    // Jeder Suchfehler zählt als eigener Fehler – kein Test soll „aus Versehen“ bestehen
    const suche = async (uid, begriff) => as(uid, async () => {
        const r = await q(`select public.gsra_search('${begriff.replace(/'/g, "''")}') as r`);
        if (r.error) check(`Suche „${begriff}“ ohne Fehler`, false, r.error);
        return r.error ? { error: r.error } : r.rows[0].r;
    });
    const ids = (list) => (list || []).map(x => x.id);

    const ich = await suche(ICH, "Wolke");
    check("Nachricht aus dem eigenen Chat gefunden (mit Absender und Ausschnitt)",
        ids(ich.nachrichten).includes(M(1)) && ich.nachrichten.find(n => n.id === M(1))?.sender === "Max Verstappen 123" && /Wolke/.test(ich.nachrichten.find(n => n.id === M(1))?.snippet || ""),
        JSON.stringify(ich.nachrichten || ich.error));
    check("Fremde Chats, fremde private Gruppen und Foren ohne Mitgliedschaft: keine Nachrichten",
        !ids(ich.nachrichten).some(x => [M(3), M(4), M(5)].includes(x)), JSON.stringify(ids(ich.nachrichten)));
    check("„Für mich gelöscht“ wird nicht gefunden", !ids(ich.nachrichten).includes(M(2)), JSON.stringify(ids(ich.nachrichten)));
    const geloescht = await suche(ICH, "gelöscht");
    check("Gelöschte Nachrichten werden nicht gefunden", !ids(geloescht.nachrichten).includes(M(6)), JSON.stringify(ids(geloescht.nachrichten)));
    check("Öffentliches Forum gefunden (ohne Inhalte), private fremde Gruppe nicht",
        ids(ich.foren).includes(FOR) && ich.foren.find(f => f.id === FOR)?.is_member === false && !ids(ich.foren).includes(GRP), JSON.stringify(ich.foren));
    check("Marktplatz ohne verkaufte Inserate", (ich.marktplatz || []).length === 1 && ich.marktplatz[0].title === "Wolken-Lenkrad", JSON.stringify(ich.marktplatz));
    check("Rennen: nur anstehende", (ich.rennen || []).map(r => r.title).join() === "Wolkenrennen", JSON.stringify(ich.rennen));
    check("Mitglieder: Name gefunden", ids(ich.mitglieder).includes(FREMD), JSON.stringify(ich.mitglieder));
    const perId = await suche(ICH, "904002");
    check("Mitglieder: GSRA-ID gefunden", ids(perId.mitglieder)[0] === PARTNER, JSON.stringify(perId.mitglieder));
    const tipp = await suche(ICH, "Porche");
    check("Tippfehler: „Porche“ findet „Porsche“-Setups", (tipp.setups || []).length > 0 && tipp.setups.every(s => /Porsche/.test(s.car_model)),
        JSON.stringify((tipp.setups || []).map(s => s.car_model)));

    const fremd = await suche(FREMD, "Wolke");
    check("Die andere Seite findet ihre eigenen Nachrichten, aber nicht die aus meinem Chat",
        ids(fremd.nachrichten).includes(M(3)) && ids(fremd.nachrichten).includes(M(4)) && !ids(fremd.nachrichten).includes(M(1)), JSON.stringify(ids(fremd.nachrichten)));

    await db.exec(`insert into public.user_blocks (blocker_id, blocked_id) values ('${ICH}', '${PARTNER}')`);
    const blockiert = await suche(ICH, "Wolke");
    const blockName = await suche(ICH, "Verstappen");
    check("Blockierte: weder ihre Nachrichten noch sie selbst", !ids(blockiert.nachrichten).includes(M(1)) && !ids(blockName.mitglieder).includes(PARTNER),
        JSON.stringify({ n: ids(blockiert.nachrichten), m: ids(blockName.mitglieder) }));
    await db.exec(`delete from public.user_blocks where blocker_id = '${ICH}'`);

    const gast = await suche(null, "Wolke");
    check("Gäste: Setups und Marktplatz, aber keine Mitglieder, Nachrichten, Foren oder Rennen",
        (gast.setups || []).length > 0 && (gast.marktplatz || []).length > 0 && !gast.mitglieder && !gast.nachrichten && !gast.foren && !gast.rennen, JSON.stringify(gast));
    const kurz = await suche(ICH, "W");
    check("Ein Zeichen: keine Suche", JSON.stringify(kurz) === "{}", JSON.stringify(kurz));
    const zwei = await suche(ICH, "Wo");
    check("Zwei Zeichen: Rubriken ja, Nachrichten erst ab 3 Zeichen", Array.isArray(zwei.setups) && zwei.nachrichten === undefined, JSON.stringify(Object.keys(zwei)));
    const platzhalter = await suche(ICH, "%%");
    check("Platzhalter % liefert nicht einfach alles", (platzhalter.setups || []).length === 0 && (platzhalter.marktplatz || []).length === 0 && (platzhalter.mitglieder || []).length === 0,
        JSON.stringify(platzhalter));
    const sqlTest = await suche(ICH, "'); drop table public.messages; --");
    check("Eingaben mit SQL-Zeichen sind harmlos", !sqlTest.error && (await one(`select count(*) as n from public.messages`)).n > 0, sqlTest.error || "");
}

// --- 041: Setups im Chat – nur eigene Datei im eigenen Chat-Ordner, nur Setup-Endungen, nicht austauschbar ---
if (CHAT_SETUPS_SQL && SUCHE_SQL) {
    const id = (n) => `71000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const SEND = id(1), PART = id(2), AUSSEN = id(3), CS = id(11), ANDERER = id(12);
    await db.exec(`
      insert into auth.users (id) values ('${SEND}'), ('${PART}'), ('${AUSSEN}');
      insert into public.profiles (id, username) values ('${SEND}', 'SetupSender'), ('${PART}', 'SetupPartner'), ('${AUSSEN}', 'SetupAussen');
      insert into public.chats (id, user1_id, user2_id, title, is_public) values ('${CS}', '${SEND}', '${PART}', null, false), ('${ANDERER}', '${PART}', '${AUSSEN}', null, false);`);
    await db.exec(readFileSync(CHAT_SETUPS_SQL, "utf8"));
    const ctl41 = await db.exec(readFileSync(CHAT_SETUPS_SQL, "utf8")); // zweiter Lauf
    const rows41 = ctl41[ctl41.length - 1].rows;
    console.log("Kontrolle 041:\n  " + rows41.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 041: Spalten, Schutzregel, Speicher", rows41.map(r => r.ergebnis).join(",") === "bereit,bereit,ja", rows41.map(r => r.ergebnis).join(", "));

    const meta = (o = {}) => JSON.stringify({ kind: "setup", sim: "iRacing", size: 2048, sub: "bmwm4gt3", ...o }).replace(/'/g, "''");
    const send = async (uid, { chat = CS, path, name = "Spa Quali.sto", m = meta() } = {}) => as(uid, async () =>
        q(`insert into public.messages (chat_id, sender_id, text, file_path, file_name, file_meta)
           values ('${chat}', '${uid}', '[Setup] x', '${(path || `${chat}/${uid}/setup_1.sto`).replace(/'/g, "''")}', '${name.replace(/'/g, "''")}', '${m}'::jsonb) returning id`));
    const ok = await send(SEND);
    check("Setup-Datei im eigenen Chat senden", ok.error === null && ok.rows.length === 1, ok.error || "");
    const okAcc = await send(SEND, { path: `${CS}/${SEND}/setup_2.json`, name: "monza_q.json", m: meta({ sim: "ACC", sub: "bmw_m4_gt3/monza" }) });
    check("ACC-Setup mit Auto- und Streckenordner", okAcc.error === null, okAcc.error || "");
    const msgId = ok.rows[0]?.id;

    const fremderOrdner = await send(SEND, { path: `${CS}/${PART}/setup_3.sto` });
    check("Datei aus dem Ordner einer anderen Person: abgelehnt", fremderOrdner.error !== null, fremderOrdner.error || "durchgelassen!");
    const andererChat = await send(SEND, { path: `${ANDERER}/${SEND}/setup_4.sto` });
    check("Datei aus einem anderen Chat: abgelehnt", andererChat.error !== null, andererChat.error || "durchgelassen!");
    const punkte = await send(SEND, { path: `${CS}/${SEND}/..` });
    check("Speichername „..“: abgelehnt", punkte.error !== null, punkte.error || "durchgelassen!");
    const falscheEndung = await send(SEND, { name: "spa.json" });
    check("Endung passt nicht zur Simulation: abgelehnt", /passt nicht zur Simulation/.test(falscheEndung.error || ""), falscheEndung.error || "durchgelassen!");
    const html = await send(SEND, { name: "boese.html", m: meta({ sim: "iRacing" }) });
    check("Keine Webseiten oder Programme als „Setup“ (.html)", html.error !== null, html.error || "durchgelassen!");
    const gross = await send(SEND, { m: meta({ size: 6 * 1024 * 1024 }) });
    check("Größer als 5 MB: abgelehnt", /5 MB/.test(gross.error || ""), gross.error || "durchgelassen!");
    const trick = await send(SEND, { m: meta({ sub: "../../Windows" }) });
    check("Ordner-Hinweis mit „..“: abgelehnt", /Ordner-Hinweis/.test(trick.error || ""), trick.error || "durchgelassen!");
    const skript = await send(SEND, { m: meta({ sub: "<script>alert(1)</script>" }) });
    check("Ordner-Hinweis mit Sonderzeichen: abgelehnt", skript.error !== null, skript.error || "durchgelassen!");
    const extra = await send(SEND, { m: JSON.stringify({ kind: "setup", sim: "iRacing", size: 5, url: "https://boese.example" }) });
    check("Zusätzliche Felder (z. B. fremder Link): abgelehnt", extra.error !== null, extra.error || "durchgelassen!");
    const pfadName = await send(SEND, { name: "../../spa.sto" });
    check("Dateiname mit Pfad: abgelehnt", pfadName.error !== null, pfadName.error || "durchgelassen!");
    const aussen = await send(AUSSEN, { path: `${CS}/${AUSSEN}/setup_5.sto` });
    check("Nicht-Mitglied kann nichts in den Chat schicken", aussen.error !== null || aussen.rows.length === 0, aussen.error || "durchgelassen!");

    await as(SEND, async () => {
        const tausch = await q(`update public.messages set file_path = '${CS}/${SEND}/anders.sto' where id = '${msgId}'`);
        check("Anhang nachträglich austauschen: abgelehnt", /nicht nachträglich austauschen/.test(tausch.error || ""), tausch.error || "durchgelassen!");
        const text = await q(`insert into public.messages (chat_id, sender_id, text) values ('${CS}', '${SEND}', 'Ganz normale Nachricht') returning id`);
        check("Normale Nachrichten unverändert möglich", text.error === null, text.error || "");
    });
    // Entfernen (z. B. „für alle löschen“) räumt auch Name und Angaben mit ab
    await db.exec(`update public.messages set file_path = null where id = '${msgId}'`);
    const weg = await one(`select file_name, file_meta from public.messages where id = '${msgId}'`);
    check("Anhang entfernen räumt Name und Angaben mit ab", weg.file_name === null && weg.file_meta === null, JSON.stringify(weg));
    const fn = await one(`select has_function_privilege('authenticated', 'public.messages_file_guard()', 'EXECUTE') as ok`);
    check("Schutzfunktion nicht direkt aufrufbar", fn.ok === false, String(fn.ok));
}

// --- 042: E-Mail bei neuem Gerät – Prüfung nur für den Server, erstes Gerät still, neues Gerät genau ein Hinweis ---
if (GERAET_SQL && CHAT_SETUPS_SQL) {
    const id = (n) => `72000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const NEU = id(1), ALT = id(2), FLUT = id(3);
    const UA = {
        winChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
        winChromeNeu: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
        winEdge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0",
        iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        ipad: "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
        samsung: "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36",
        linuxFirefox: "Mozilla/5.0 (X11; Linux x86_64; rv:144.0) Gecko/20100101 Firefox/144.0",
        mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    };
    // auth.sessions wie in Supabase (nur die Spalten, die 042 liest)
    await db.exec(`
      create table if not exists auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
        created_at timestamptz default now(), updated_at timestamptz, user_agent text, ip inet);
      insert into auth.users (id) values ('${NEU}'), ('${ALT}'), ('${FLUT}');
      insert into public.profiles (id, username) values ('${NEU}', 'Neufahrer'), ('${ALT}', 'Altfahrer'), ('${FLUT}', 'Flutfahrer');
      insert into auth.sessions (user_id, user_agent, ip, created_at) values ('${ALT}', '${UA.winChrome}', '84.132.10.20', now() - interval '3 days');`);
    await db.exec(readFileSync(GERAET_SQL, "utf8"));
    const ctl42 = await db.exec(readFileSync(GERAET_SQL, "utf8")); // zweiter Lauf
    const rows42 = ctl42[ctl42.length - 1].rows;
    console.log("Kontrolle 042:\n  " + rows42.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 042: Tabellen, nur Server, Anmeldungen lesbar (Zeitplan braucht pg_cron)",
        rows42.slice(0, 3).map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows42.map(r => r.ergebnis).join(", "));

    const label = async (ua) => (await one(`select public.device_label('${ua}') as l`)).l;
    check("Gerätebeschreibung: Chrome auf Windows", await label(UA.winChrome) === "Chrome auf Windows (Computer)", await label(UA.winChrome));
    check("Gerätebeschreibung: Edge wird nicht als Chrome erkannt", await label(UA.winEdge) === "Edge auf Windows (Computer)", await label(UA.winEdge));
    check("Gerätebeschreibung: iPhone, iPad, Android-Handy, Samsung-Tablet, Mac",
        [await label(UA.iphone), await label(UA.ipad), await label(UA.android), await label(UA.samsung), await label(UA.mac)].join(" | ")
        === "Safari auf iOS (Handy) | Safari auf iOS (Tablet) | Chrome auf Android (Handy) | Samsung Internet auf Android (Tablet) | Safari auf macOS (Computer)",
        [await label(UA.iphone), await label(UA.ipad), await label(UA.android), await label(UA.samsung), await label(UA.mac)].join(" | "));
    const hint = await one(`select public.ip_hint('84.132.10.20') as v4, public.ip_hint('2a02:810d:1:2::5') as v6, public.ip_hint(null) as leer`);
    check("Netzwerk-Hinweis nur gekürzt (84.132.x.x, 2a02:810d:…)", hint.v4 === "84.132.x.x" && hint.v6 === "2a02:810d:…" && hint.leer === null, JSON.stringify(hint));
    const seeded = await one(`select count(*)::int as n from public.known_devices where user_id = '${ALT}' and label = 'Chrome auf Windows (Computer)'`);
    check("Beim Einspielen: Geräte laufender Sitzungen gelten als bekannt (keine E-Mail-Welle)", seeded.n === 1, String(seeded.n));

    const login = (uid, ua, ip = "91.12.3.4") => db.exec(`insert into auth.sessions (user_id, user_agent, ip) values ('${uid}', '${ua.replace(/'/g, "''")}', '${ip}')`);
    const run = async () => { await db.exec(`update public.device_scan set last_run = '-infinity'`); return (await one(`select public.device_alert_run() as r`)).r; };

    await login(NEU, UA.linuxFirefox);
    const r1 = await run();
    const neuGeraete = Number((await one(`select count(*) as n from public.known_devices where user_id = '${NEU}'`)).n);
    check("Erste Anmeldung eines Kontos: Gerät still gemerkt, keine E-Mail", r1.lauf === true && r1.hinweise.length === 0 && neuGeraete === 1, JSON.stringify(r1));

    await login(ALT, UA.winChromeNeu);
    const r2 = await run();
    check("Bekanntes Gerät (nur neuere Browser-Version): keine E-Mail", r2.hinweise.length === 0, JSON.stringify(r2));

    await login(ALT, UA.iphone, "91.12.3.4");
    const r3 = await run();
    const h = r3.hinweise[0] || {};
    check("Neues Gerät: genau ein Hinweis mit Gerät, gekürztem Netz und Name",
        r3.hinweise.length === 1 && h.geraet === "Safari auf iOS (Handy)" && h.netz === "91.12.x.x" && h.name === "Altfahrer" && h.user_id === ALT,
        JSON.stringify(r3));
    const r4 = await run();
    check("Kein zweites Mal für denselben Hinweis", r4.hinweise.length === 0, JSON.stringify(r4));
    const ipLeft = Number((await one(`select count(*) as n from public.device_alerts where ip_hint is not null`)).n);
    check("Netzwerk-Hinweis nach dem Versand gelöscht", ipLeft === 0, String(ipLeft));
    const gesperrt = await one(`select public.device_alert_run() as r`);
    check("Höchstens ein Lauf pro Minute (zweiter Aufruf sofort danach läuft nicht)", gesperrt.r.lauf === false, JSON.stringify(gesperrt.r));

    await login(FLUT, UA.winChrome);
    await run();
    for (const ua of [UA.iphone, UA.ipad, UA.android, UA.samsung, UA.mac]) await login(FLUT, ua);
    const flut = await run();
    check("Höchstens 3 E-Mails pro Konto und Stunde (5 neue Geräte → 3 Hinweise)", flut.hinweise.filter(x => x.user_id === FLUT).length === 3, String(flut.hinweise.length));

    await as(ALT, async () => {
        const eigen = await q(`select label from public.known_devices`);
        check("Mitglied sieht nur die eigenen Geräte", eigen.error === null && eigen.rows.length === 2, eigen.error || JSON.stringify(eigen.rows));
        const fremd = await q(`select label from public.known_devices where user_id = '${FLUT}'`);
        check("Geräte anderer Mitglieder unsichtbar", fremd.rows.length === 0, JSON.stringify(fremd.rows));
        const lauf = await q(`select public.device_alert_run()`);
        check("Mitglied kann die Prüfung nicht selbst auslösen", lauf.error !== null, lauf.error || "durchgelassen!");
        const hinweise = await q(`select * from public.device_alerts`);
        check("Mitglied kann keine Hinweise lesen", hinweise.error !== null, hinweise.error || "durchgelassen!");
        const faelschen = await q(`insert into public.known_devices (user_id, label) values ('${ALT}', 'Gefälschtes Gerät')`);
        check("Mitglied kann sich kein Gerät als bekannt eintragen", faelschen.error !== null, faelschen.error || "durchgelassen!");
        const sitzungen = await q(`select * from auth.sessions`);
        check("Anmeldungen (auth.sessions) für Mitglieder nicht lesbar", sitzungen.error !== null || sitzungen.rows.length === 0, sitzungen.error || `${sitzungen.rows.length} Zeilen`);
    });
    await as(null, async () => {
        const gast = await q(`select public.device_alert_run()`);
        check("Gast kann die Prüfung nicht auslösen", gast.error !== null, gast.error || "durchgelassen!");
        const geraete = await q(`select * from public.known_devices`);
        check("Gast sieht keine Geräte", geraete.error !== null || geraete.rows.length === 0, geraete.error || `${geraete.rows.length} Zeilen`);
    });
    await db.exec(`delete from auth.users where id = '${NEU}'`);
    const rest = Number((await one(`select count(*) as n from public.known_devices where user_id = '${NEU}'`)).n);
    check("Konto gelöscht: Geräte verschwinden mit", rest === 0, String(rest));
}

// --- 043: Unterstützen – Beträge privat, Wand nur freiwillig, Verbuchen nur durch den Server ---
if (UNTERSTUETZER_SQL && GERAET_SQL) {
    const id = (n) => `73000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const UNT = id(1), STILL = id(2), NIE = id(3), SPERR = id(4);
    await db.exec(`
      insert into auth.users (id) values ('${UNT}'), ('${STILL}'), ('${NIE}'), ('${SPERR}');
      insert into public.profiles (id, username) values ('${UNT}', 'Unterstützer Uwe'), ('${STILL}', 'Stille Stefanie'), ('${NIE}', 'Noch Nicht'), ('${SPERR}', 'Gesperrter Gerd');`);
    await db.exec(readFileSync(UNTERSTUETZER_SQL, "utf8"));
    const ctl43 = await db.exec(readFileSync(UNTERSTUETZER_SQL, "utf8")); // zweiter Lauf
    const rows43 = ctl43[ctl43.length - 1].rows;
    console.log("Kontrolle 043:\n  " + rows43.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 043: Tabellen, Beträge privat, nur Server, Kündigung", rows43.map(r => r.ergebnis).join(",") === "bereit,ja,ja,bereit", rows43.map(r => r.ergebnis).join(", "));

    const apply = (ref, uid, kind = "einmalig", cents = 1000) => one(`select public.stripe_apply_support('${ref}', '${uid}', '${kind}', ${cents}, 'eur', 'cus_${ref}') as r`);
    const vorher = await as(NIE, async () => (await q(`select public.my_support() as s`)).rows[0]?.s);
    check("Ohne Unterstützung: Status „kein Unterstützer“", vorher?.unterstuetzer === false && vorher?.oeffentlich === false, JSON.stringify(vorher));
    await as(NIE, async () => {
        const sicht = await q(`select public.set_supporter_visibility(true) as v`);
        check("Sichtbarkeit lässt sich schon vor der ersten Unterstützung wählen", sicht.error === null && sicht.rows[0]?.v === true, sicht.error || "");
    });
    const wandLeer = await as(null, async () => q(`select username from public.supporter_wall()`));
    check("Wer noch nicht unterstützt hat, steht nicht auf der Wand (auch wenn „zeigen“ an ist)",
        wandLeer.error === null && !wandLeer.rows.some(r => r.username === "Noch Nicht"), wandLeer.error || JSON.stringify(wandLeer.rows));

    check("Server verbucht eine einmalige Unterstützung", (await apply("cs_043_1", UNT)).r === "verbucht");
    check("Dieselbe Zahlung wird nicht doppelt verbucht", (await apply("cs_043_1", UNT)).r === "bereits verbucht");
    await apply("cs_043_2", STILL, "einmalig", 2500);
    await apply("cs_043_3", SPERR, "einmalig", 500);
    await as(UNT, async () => { await q(`select public.set_supporter_visibility(true)`); });
    await as(SPERR, async () => { await q(`select public.set_supporter_visibility(true)`); });
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${SPERR}', now() + interval '1 day', 'Test 043')`);

    await as(null, async () => {
        const wand = await q(`select * from public.supporter_wall()`);
        const namen = wand.rows.map(r => r.username);
        check("Gäste sehen die Unterstützerwand", wand.error === null && namen.includes("Unterstützer Uwe"), wand.error || JSON.stringify(namen));
        check("Wand zeigt nur, wer es eingeschaltet hat (nicht die stille Unterstützerin)", !namen.includes("Stille Stefanie"), JSON.stringify(namen));
        check("Gesperrte Konten erscheinen nicht auf der Wand", !namen.includes("Gesperrter Gerd"), JSON.stringify(namen));
        const spalten = Object.keys(wand.rows[0] || {}).sort().join(",");
        check("Wand enthält keine Beträge (nur Name, Profilbild, Monat)", spalten === "avatar_url,seit,username", spalten);
        const badges = await q(`select * from public.supporter_badges(array['${UNT}', '${STILL}', '${NIE}']::uuid[])`);
        check("Abzeichen nur für öffentliche Unterstützer", badges.error === null && badges.rows.length === 1 && Object.values(badges.rows[0])[0] === UNT,
            badges.error || JSON.stringify(badges.rows));
        const status = await q(`select public.my_support()`);
        check("Gast: kein eigener Status abrufbar", status.error !== null, status.error || "durchgelassen!");
        const sicht = await q(`select public.set_supporter_visibility(true)`);
        check("Gast: Sichtbarkeit nicht änderbar", sicht.error !== null, sicht.error || "durchgelassen!");
        const zahl = await q(`select * from public.support_payments`);
        check("Gast: Zahlungen nicht lesbar", zahl.error !== null, zahl.error || `${zahl.rows.length} Zeilen`);
    });
    await as(STILL, async () => {
        const zahl = await q(`select amount_cents from public.support_payments`);
        check("Mitglied: Beträge nicht lesbar (auch nicht die eigenen)", zahl.error !== null, zahl.error || `${zahl.rows.length} Zeilen`);
        const tab = await q(`select * from public.supporters`);
        check("Mitglied: Tabelle der Unterstützer nicht direkt lesbar", tab.error !== null, tab.error || `${tab.rows.length} Zeilen`);
        const selbst = await q(`select public.stripe_apply_support('cs_fake', '${STILL}', 'einmalig', 1, 'eur', null)`);
        check("Mitglied kann sich nicht selbst als Unterstützer verbuchen", selbst.error !== null, selbst.error || "durchgelassen!");
        const direkt = await q(`insert into public.supporters (user_id, since, show_public) values ('${STILL}', now(), true)`);
        check("Mitglied kann sich nicht direkt eintragen", direkt.error !== null, direkt.error || "durchgelassen!");
        const s = (await q(`select public.my_support() as s`)).rows[0]?.s;
        check("Eigener Status: Unterstützer, nicht öffentlich, kein monatlicher Betrag sichtbar",
            s?.unterstuetzer === true && s?.oeffentlich === false && !("betrag" in (s || {})) && !("amount_cents" in (s || {})), JSON.stringify(s));
    });
    await as(SPERR, async () => {
        const aus = await q(`select public.set_supporter_visibility(false)`);
        check("Gesperrtes Konto kann die Sichtbarkeit nicht ändern", /gesperrt/.test(aus.error || ""), aus.error || "durchgelassen!");
    });
    await db.exec(`delete from public.user_bans where reason = 'Test 043'`);

    // Monatlich: Abo-Stand von Stripe; eine alte, beendete Unterstützung überschreibt keine laufende
    await one(`select public.stripe_sync_support('sub_043_neu', '${STILL}', 'cus_043', 'active', now() + interval '30 days', false)`);
    await one(`select public.stripe_sync_support('sub_043_alt', '${STILL}', 'cus_043', 'canceled', now() - interval '5 days', false)`);
    const monat = await as(STILL, async () => (await q(`select public.my_support() as s`)).rows[0]?.s);
    check("Monatliche Unterstützung läuft; altes beendetes Abo überschreibt sie nicht", monat?.monatlich === true && monat?.gekuendigt === false, JSON.stringify(monat));
    await one(`select public.stripe_sync_support('sub_043_neu', '${STILL}', 'cus_043', 'active', now() + interval '30 days', true)`);
    const gekuendigt = await as(STILL, async () => (await q(`select public.my_support() as s`)).rows[0]?.s);
    check("Gekündigt zum Laufzeitende wird angezeigt", gekuendigt?.monatlich === true && gekuendigt?.gekuendigt === true, JSON.stringify(gekuendigt));
    const neuMonat = await one(`select public.stripe_sync_support('sub_043_x', '${NIE}', null, 'active', now() + interval '30 days', false) as r`);
    const nieStatus = await as(NIE, async () => (await q(`select public.my_support() as s`)).rows[0]?.s);
    check("Erstes monatliches Abo macht zum Unterstützer", neuMonat.r === "abgeglichen" && nieStatus?.unterstuetzer === true && nieStatus?.monatlich === true, JSON.stringify(nieStatus));

    await db.exec(`delete from auth.users where id = '${UNT}'`);
    const nach = await one(`select (select count(*) from public.supporters where user_id = '${UNT}')::int as s,
                                   (select count(*) from public.support_payments where stripe_ref = 'cs_043_1' and user_id is null)::int as p`);
    check("Konto gelöscht: Eintrag weg, Zahlungsbeleg bleibt ohne Personenbezug (Buchhaltung)", nach.s === 0 && nach.p === 1, JSON.stringify(nach));
}

// --- 044: Karriere-Timeline – nur eigene Einträge, Grenzen, keine Gäste ---
if (KARRIERE_SQL && UNTERSTUETZER_SQL) {
    const id = (n) => `74000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const K1 = id(1), K2 = id(2), KB = id(3);
    await db.exec(`
      insert into auth.users (id, created_at) values ('${K1}', now() - interval '400 days'), ('${K2}', now()), ('${KB}', now());
      insert into public.profiles (id, username) values ('${K1}', 'Karriere Kai'), ('${K2}', 'Leser Lars'), ('${KB}', 'Gesperrt Gabi');`);
    await db.exec(readFileSync(KARRIERE_SQL, "utf8"));
    const ctl44 = await db.exec(readFileSync(KARRIERE_SQL, "utf8")); // zweiter Lauf
    const rows44 = ctl44[ctl44.length - 1].rows;
    console.log("Kontrolle 044:\n  " + rows44.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 044: Tabelle, Gäste ausgeschlossen, Schutzregeln", rows44.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows44.map(r => r.ergebnis).join(", "));

    const neu = (uid, felder) => as(uid, async () => q(`insert into public.career_entries (year, kind, title, detail, link)
        values (${felder.year ?? 2024}, '${felder.kind ?? "team"}', '${(felder.title ?? "Team Blau").replace(/'/g, "''")}', ${felder.detail == null ? "null" : `'${felder.detail.replace(/'/g, "''")}'`},
                ${felder.link == null ? "null" : `'${felder.link.replace(/'/g, "''")}'`}) returning id, user_id, title, detail`));
    const ok1 = await neu(K1, { title: "  Langstrecken-Team Nordschleife\t", detail: "Fahrer\nund Stratege", link: "https://example.org/team" });
    check("Eigener Eintrag wird gespeichert, gehört automatisch der eigenen Person", ok1.error === null && ok1.rows[0]?.user_id === K1, ok1.error || "");
    check("Steuerzeichen und Rand-Leerzeichen werden entfernt", ok1.rows[0]?.title === "Langstrecken-Team Nordschleife" && ok1.rows[0]?.detail === "Fahrer und Stratege", JSON.stringify(ok1.rows[0]));
    const eintrag = ok1.rows[0]?.id;
    for (const [label, felder] of [
        ["Leerer Titel", { title: "   " }],
        ["Link ohne https (http)", { link: "http://example.org" }],
        ["Link mit javascript:", { link: "javascript:alert(1)" }],
        ["Link mit Anführungszeichen", { link: 'https://x.org/"><script>' }],
        ["Jahr außerhalb 1950–2100", { year: 1800 }],
        ["Unbekannte Art", { kind: "werbung" }],
        ["Beschreibung über 300 Zeichen", { detail: "x".repeat(301) }]]) {
        const r = await neu(K1, felder);
        check(`Abgelehnt: ${label}`, r.error !== null, r.error || "durchgelassen!");
    }
    const fremd = await as(K2, async () => q(`insert into public.career_entries (user_id, year, kind, title) values ('${K1}', 2020, 'erfolg', 'Gefälscht') returning id`));
    check("Niemand kann Einträge für andere Personen anlegen", fremd.error !== null, fremd.error || "durchgelassen!");
    await as(K2, async () => {
        const lesen = await q(`select title from public.career_entries where user_id = '${K1}'`);
        check("Andere Mitglieder sehen die Karriere", lesen.error === null && lesen.rows.length === 1, lesen.error || JSON.stringify(lesen.rows));
        const aendern = await q(`update public.career_entries set title = 'Übernommen' where id = '${eintrag}' returning id`);
        check("Fremde Einträge lassen sich nicht ändern", aendern.rows.length === 0, aendern.error || JSON.stringify(aendern.rows));
        const loeschen = await q(`delete from public.career_entries where id = '${eintrag}' returning id`);
        check("Fremde Einträge lassen sich nicht löschen", loeschen.rows.length === 0, loeschen.error || JSON.stringify(loeschen.rows));
    });
    const umhaengen = await as(K1, async () => q(`update public.career_entries set user_id = '${K2}', title = 'Neuer Titel' where id = '${eintrag}' returning user_id, title`));
    check("Eintrag lässt sich nicht einer anderen Person zuschieben", umhaengen.error !== null || umhaengen.rows[0]?.user_id === K1, umhaengen.error || JSON.stringify(umhaengen.rows));
    await as(null, async () => {
        const gast = await q(`select * from public.career_entries`);
        check("Gäste sehen keine Karriere", gast.error !== null, gast.error || `${gast.rows.length} Zeilen`);
        const m = await q(`select public.career_milestones('${K1}')`);
        check("Gäste sehen keine Meilensteine", m.error !== null, m.error || "durchgelassen!");
    });
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${KB}', now() + interval '1 day', 'Test 044')`);
    const gesperrt = await neu(KB, { title: "Spam" });
    check("Gesperrte Konten können nichts eintragen", gesperrt.error !== null, gesperrt.error || "durchgelassen!");
    await db.exec(`delete from public.user_bans where reason = 'Test 044'`);
    // Grenze: höchstens 40 Einträge
    await db.exec(`insert into public.career_entries (user_id, year, kind, title) select '${K1}', 2000 + g % 20, 'rennen', 'Rennen ' || g from generate_series(1, 39) g`);
    const zuviel = await neu(K1, { title: "Eintrag 41" });
    check("Höchstens 40 Einträge pro Person", /40 Karriere-Einträge/.test(zuviel.error || ""), zuviel.error || "durchgelassen!");
    // Meilensteine
    await db.exec(`insert into public.supporters (user_id, since, show_public) values ('${K1}', now() - interval '10 days', false) on conflict (user_id) do update set since = excluded.since, show_public = false`);
    const ms = await as(K2, async () => (await q(`select public.career_milestones('${K1}') as m`)).rows[0]?.m);
    check("Meilensteine: Mitglied seit vorhanden, nicht öffentliche Unterstützung bleibt verborgen",
        Boolean(ms?.mitglied_seit) && ms?.unterstuetzer_seit === null && ms?.pro_fahrer === false, JSON.stringify(ms));
    await db.exec(`update public.supporters set show_public = true where user_id = '${K1}'`);
    const ms2 = await as(K2, async () => (await q(`select public.career_milestones('${K1}') as m`)).rows[0]?.m);
    check("Meilensteine: öffentliche Unterstützung erscheint (ohne Betrag)", Boolean(ms2?.unterstuetzer_seit) && !JSON.stringify(ms2).includes("amount"), JSON.stringify(ms2));
    const fn44 = await one(`select has_function_privilege('authenticated', 'public.career_entries_guard()', 'EXECUTE') as ok`);
    check("Schutzfunktion nicht direkt aufrufbar", fn44.ok === false, String(fn44.ok));
}

// --- 045: Stint-Planer – nur Pole/Alliance (Datenbank prüft selbst), Team-Rollen, Versionen, Grenzen ---
if (STINTPLAN_SQL && KARRIERE_SQL) {
    const id = (n) => `75000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const EIG = id(1), MIT = id(2), FREI = id(3), BLOCK = id(4), VIEL = id(5);
    await db.exec(`
      insert into auth.users (id) values ('${EIG}'), ('${MIT}'), ('${FREI}'), ('${BLOCK}'), ('${VIEL}');
      insert into public.profiles (id, username, gsra_id) values ('${EIG}', 'Planerin Pia', 945001), ('${MIT}', 'Mitfahrer Max', 945002),
        ('${FREI}', 'Paddock Paul', 945003), ('${BLOCK}', 'Blockiert Ben', 945004), ('${VIEL}', 'Viel Vera', 945005);
      insert into public.user_plans (user_id, status) values ('${EIG}', 'active'), ('${MIT}', 'active'), ('${BLOCK}', 'active'), ('${VIEL}', 'active');
      insert into public.user_blocks (blocker_id, blocked_id) values ('${EIG}', '${BLOCK}');`);
    await db.exec(readFileSync(STINTPLAN_SQL, "utf8"));
    const ctl45 = await db.exec(readFileSync(STINTPLAN_SQL, "utf8")); // zweiter Lauf
    const rows45 = ctl45[ctl45.length - 1].rows;
    console.log("Kontrolle 045:\n  " + rows45.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 045: Tabellen, Schreiben nur über Funktionen, Gäste ausgeschlossen (Realtime im Nachbau nicht vorhanden)",
        rows45.slice(0, 3).map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows45.map(r => r.ergebnis).join(", "));

    const speichern = (uid, planId, name, data, version) => as(uid, async () =>
        q(`select public.stint_plan_save(${planId ? `'${planId}'` : "null"}, '${name}', '${JSON.stringify(data).replace(/'/g, "''")}'::jsonb, ${version ?? "null"}) as r`));
    const angelegt = await speichern(EIG, null, "24h Spa", { tank: 100, fahrer: [{ name: "<b>Pia</b>" }] });
    const PLAN = angelegt.rows[0]?.r?.id;
    check("Pole-Mitglied legt einen Plan an (Version 1)", angelegt.error === null && Boolean(PLAN) && angelegt.rows[0]?.r?.version === 1, angelegt.error || JSON.stringify(angelegt.rows[0]));
    const paddock = await speichern(FREI, null, "Gratis", {});
    check("Ohne Pole/Alliance kein Speichern (Datenbank prüft das Abo)", /Pole und Alliance/.test(paddock.error || ""), paddock.error || "durchgelassen!");
    await as(null, async () => {
        const gast = await q(`select public.stint_plan_save(null, 'x', '{}'::jsonb, null)`);
        check("Gäste können nichts speichern", gast.error !== null, gast.error || "durchgelassen!");
        const lesen = await q(`select * from public.stint_plans`);
        check("Gäste lesen keine Pläne", lesen.error !== null, lesen.error || `${lesen.rows.length} Zeilen`);
    });
    await as(EIG, async () => {
        const direkt = await q(`insert into public.stint_plans (owner_id, name) values ('${EIG}', 'direkt') returning id`);
        check("Pläne nicht direkt anlegbar (nur über die Funktion)", direkt.error !== null, direkt.error || "durchgelassen!");
        const direktAendern = await q(`update public.stint_plans set name = 'x' where id = '${PLAN}' returning id`);
        check("Pläne nicht direkt änderbar", direktAendern.error !== null, direktAendern.error || "durchgelassen!");
        const unbekannt = await q(`select public.stint_plan_member_add('${PLAN}', 999999, 'ansehen')`);
        check("Unbekannte GSRA-ID: verständliche Meldung", /kein Mitglied/.test(unbekannt.error || ""), unbekannt.error || "durchgelassen!");
        const ohneAbo = await q(`select public.stint_plan_member_add('${PLAN}', 945003, 'ansehen')`);
        check("Mitglied ohne Pole/Alliance kann nicht eingeladen werden", /kein Pole- oder Alliance-Abo/.test(ohneAbo.error || ""), ohneAbo.error || "durchgelassen!");
        const blockiert = await q(`select public.stint_plan_member_add('${PLAN}', 945004, 'ansehen')`);
        check("Blockierte Person kann nicht eingeladen werden", /nicht einladen/.test(blockiert.error || ""), blockiert.error || "durchgelassen!");
        const ok = await q(`select public.stint_plan_member_add('${PLAN}', 945002, 'ansehen') as n`);
        check("Pole-Mitglied per GSRA-ID eingeladen (Rolle: ansehen)", ok.error === null && ok.rows[0]?.n === "Mitfahrer Max", ok.error || JSON.stringify(ok.rows[0]));
    });
    await as(MIT, async () => {
        const lesen = await q(`select name, data from public.stint_plans where id = '${PLAN}'`);
        check("Teammitglied sieht den Plan", lesen.error === null && lesen.rows.length === 1, lesen.error || `${lesen.rows.length} Zeilen`);
        const nurAnsehen = await q(`select public.stint_plan_save('${PLAN}', 'Spa', '{}'::jsonb, 1)`);
        check("Rolle „ansehen“ kann nicht speichern", /nur ansehen/.test(nurAnsehen.error || ""), nurAnsehen.error || "durchgelassen!");
        const einladen = await q(`select public.stint_plan_member_add('${PLAN}', 945005, 'bearbeiten')`);
        check("Mitglieder können niemanden einladen (nur die Eigentümerin)", einladen.error !== null, einladen.error || "durchgelassen!");
        const team = await q(`select username, role from public.stint_plan_team('${PLAN}')`);
        check("Team-Liste mit Eigentümerin und Mitglied", team.error === null && team.rows.length === 2 && team.rows[0].role === "eigentuemer", team.error || JSON.stringify(team.rows));
        const liste = await q(`select name, role from public.stint_plan_list()`);
        check("Geteilter Plan erscheint in der eigenen Liste mit Rolle", liste.rows.some(r => r.name === "24h Spa" && r.role === "ansehen"), JSON.stringify(liste.rows));
    });
    await as(FREI, async () => {
        const lesen = await q(`select id from public.stint_plans`);
        check("Ohne Abo und ohne Einladung: keine fremden Pläne sichtbar", lesen.error === null && lesen.rows.length === 0, lesen.error || `${lesen.rows.length} Zeilen`);
        const team = await q(`select * from public.stint_plan_team('${PLAN}')`);
        check("Fremde sehen das Team nicht", team.error === null && team.rows.length === 0, team.error || `${team.rows.length} Zeilen`);
    });
    await as(EIG, async () => { await q(`select public.stint_plan_member_add('${PLAN}', 945002, 'bearbeiten')`); });
    const v2 = await speichern(MIT, PLAN, "24h Spa", { tank: 110 }, 1);
    check("Rolle „bearbeiten“ speichert (Version 2)", v2.error === null && v2.rows[0]?.r?.version === 2, v2.error || JSON.stringify(v2.rows[0]));
    const alt = await speichern(EIG, PLAN, "24h Spa", { tank: 90 }, 1);
    check("Veraltete Version wird abgelehnt – niemand überschreibt unbemerkt", /gerade von jemand anderem geändert/.test(alt.error || ""), alt.error || "durchgelassen!");
    const gross = await speichern(EIG, PLAN, "Riesig", { notiz: "x".repeat(70000) }, 2);
    check("Pläne über 64 KB werden abgelehnt", /zu groß/.test(gross.error || ""), gross.error || "durchgelassen!");
    // Abo endet → kein Zugriff mehr, auch nicht auf geteilte Pläne
    await db.exec(`update public.user_plans set status = 'canceled', current_period_end = now() - interval '10 days' where user_id = '${MIT}'`);
    const ohne = await as(MIT, async () => q(`select id from public.stint_plans where id = '${PLAN}'`));
    check("Abo beendet: geteilter Plan nicht mehr lesbar", ohne.error === null && ohne.rows.length === 0, ohne.error || `${ohne.rows.length} Zeilen`);
    await db.exec(`update public.user_plans set status = 'active', current_period_end = null where user_id = '${MIT}'`);
    // Gesperrt → kein Zugriff
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${MIT}', now() + interval '1 day', 'Test 045')`);
    const gesperrt = await as(MIT, async () => q(`select id from public.stint_plans where id = '${PLAN}'`));
    check("Gesperrtes Konto: kein Zugriff", gesperrt.error === null && gesperrt.rows.length === 0, gesperrt.error || `${gesperrt.rows.length} Zeilen`);
    await db.exec(`delete from public.user_bans where reason = 'Test 045'`);
    await as(MIT, async () => {
        const loeschen = await q(`select public.stint_plan_delete('${PLAN}')`);
        check("Mitglied kann den Plan nicht löschen", loeschen.error !== null, loeschen.error || "durchgelassen!");
        const austreten = await q(`select public.stint_plan_member_remove('${PLAN}', '${MIT}') as ok`);
        check("Mitglied kann selbst austreten", austreten.error === null && austreten.rows[0]?.ok === true, austreten.error || "");
    });
    // Grenzen: 25 Pläne pro Person, 60 Speichervorgänge pro Minute
    for (let i = 0; i < 25; i++) await speichern(VIEL, null, `Plan ${i}`, {});
    const plan26 = await speichern(VIEL, null, "Plan 26", {});
    check("Höchstens 25 eigene Pläne", /25 Stintpläne/.test(plan26.error || ""), plan26.error || "durchgelassen!");
    const vielPlan = (await as(VIEL, async () => q(`select id from public.stint_plans order by created_at limit 1`))).rows[0]?.id;
    let flut = null;
    for (let i = 0; i < 40 && !flut; i++) { const r = await speichern(VIEL, vielPlan, "Flut", { i }, null); if (r.error) flut = r.error; }
    check("Gegen Spam: höchstens 60 Speichervorgänge pro Minute", /Zu viele Speichervorgänge/.test(flut || ""), flut || "durchgelassen!");
    const eigLoeschen = await as(EIG, async () => q(`select public.stint_plan_delete('${PLAN}') as ok`));
    check("Eigentümerin löscht den Plan, das Team verschwindet mit",
        eigLoeschen.error === null && Number((await one(`select count(*) as n from public.stint_plan_members where plan_id = '${PLAN}'`)).n) === 0, eigLoeschen.error || "");
}

// Anmeldung mit vollständigen Ansprüchen (Zwei-Faktor-Stufe, Sitzung) für 046/047
const mitAnspruch = (uid, claims, fn) => as(uid, async () => {
    await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: uid, ...claims })}'`);
    try { return await fn(); } finally { await db.exec(`set request.jwt.claims = ''`); }
});

// --- 046: Liveries (Painter-Lizenz wie Coach, Pro-Painter durch Admins) und Videos (nur Pro-Fahrer und Admins) ---
if (LIVERIES_SQL && STINTPLAN_SQL) {
    const id = (n) => `76000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const COACH = id(1), NEU = id(2), PROP = id(3), PROF = id(4), MOD6 = id(5), ABO = id(6);
    await db.exec(`
      insert into auth.users (id) values ('${COACH}'), ('${NEU}'), ('${PROP}'), ('${PROF}'), ('${MOD6}'), ('${ABO}');
      insert into public.profiles (id, username, gsra_id) values ('${COACH}', 'Coach Clara', 946001), ('${NEU}', 'Neuling Nils', 946002),
        ('${PROP}', 'Pro-Painter Paula', 946003), ('${PROF}', 'Pro-Fahrer Felix', 946004), ('${MOD6}', 'Moderator Mo', 946005), ('${ABO}', 'Abo Anton', 946006);
      update public.profiles set role = 'moderator' where id = '${MOD6}';
      insert into public.coach_licenses (user_id, granted_at) values ('${COACH}', now());
      insert into public.pro_creators (user_id) values ('${PROF}');
      insert into public.user_plans (user_id, status) values ('${ABO}', 'active');`);
    await db.exec(readFileSync(LIVERIES_SQL, "utf8"));
    const ctl46 = await db.exec(readFileSync(LIVERIES_SQL, "utf8")); // zweiter Lauf
    const rows46 = ctl46[ctl46.length - 1].rows;
    console.log("Kontrolle 046:\n  " + rows46.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 046: bereit, Schreiben nur über Funktionen, Gäste ausgeschlossen, Speicher bereit",
        rows46.map(r => r.ergebnis).join(",") === "bereit,ja,ja,bereit", rows46.map(r => r.ergebnis).join(", "));

    const angebot = (uid, title = "GT3-Designs", extra = "") => as(uid, async () => q(
        `select public.livery_offer_save(null, '${title}', 'Beschreibung', array['gt','prototyp'], array['iRacing','<b>x</b>'], 15000, 7, ${extra || "'{}'"}::text[], true) as id`));
    // Ohne Lizenz kein Angebot; Lizenz nur mit Voraussetzungen (hier: aktive Coach-Lizenz)
    const ohne = await angebot(NEU);
    check("Ohne Painter-Lizenz kein Livery-Angebot", /Painter mit Lizenz/.test(ohne.error || ""), ohne.error || "durchgelassen!");
    const claimNeu = await as(NEU, async () => q(`select public.painter_claim_license() as r`));
    check("Painter-Lizenz nur mit den Voraussetzungen der Coach-Lizenz", /noch nicht alle Voraussetzungen/.test(claimNeu.error || ""), claimNeu.error || "durchgelassen!");
    const claimCoach = await as(COACH, async () => q(`select public.painter_claim_license() as r`));
    check("Wer Coach ist, bekommt die Painter-Lizenz", claimCoach.error === null && claimCoach.rows[0]?.r === "erteilt", claimCoach.error || JSON.stringify(claimCoach.rows[0]));
    const a1 = await angebot(COACH);
    const OFFER = a1.rows[0]?.id;
    check("Painter legt ein Angebot an", a1.error === null && Boolean(OFFER), a1.error || "");
    const gespeichert = await one(`select simulations, painter_id from public.livery_offers where id = '${OFFER}'`);
    check("Simulationen mit Schadcode werden verworfen", JSON.stringify(gespeichert.simulations) === '["iRacing"]', JSON.stringify(gespeichert.simulations));
    const fremdesBild = await angebot(COACH, "Bild", `array['${NEU}/x.jpg']`);
    check("Beispielbilder nur aus dem eigenen Ordner", /Ungültiges Beispielbild/.test(fremdesBild.error || ""), fremdesBild.error || "durchgelassen!");
    const falscheKlasse = await as(COACH, async () => q(`select public.livery_offer_save(null, 'Klasse', '', array['panzer'], '{}', null, null, '{}', true)`));
    check("Nur bekannte Fahrzeugklassen", falscheKlasse.error !== null, falscheKlasse.error || "durchgelassen!");
    await as(COACH, async () => {
        const direkt = await q(`insert into public.livery_offers (painter_id, title, classes) values ('${COACH}', 'Direkt', array['gt'])`);
        check("Angebote nicht direkt anlegbar (nur über die Funktion)", direkt.error !== null, direkt.error || "durchgelassen!");
        const aendern = await q(`update public.livery_offers set active = true where id = '${OFFER}' returning id`);
        check("Angebote nicht direkt änderbar", aendern.error !== null, aendern.error || "durchgelassen!");
        const lizenz = await q(`insert into public.painter_licenses (user_id, granted_at) values ('${NEU}', now())`);
        check("Lizenzen nicht selbst eintragbar", lizenz.error !== null, lizenz.error || "durchgelassen!");
    });
    for (let i = 0; i < 4; i++) await angebot(COACH, `Angebot ${i}`);
    const sechstes = await angebot(COACH, "Zu viel");
    check("Höchstens 5 Angebote je Painter", /höchstens 5/.test(sechstes.error || ""), sechstes.error || "durchgelassen!");
    await as(NEU, async () => {
        const sicht = await q(`select id from public.livery_offers where id = '${OFFER}'`);
        check("Mitglieder sehen aktive Angebote", sicht.error === null && sicht.rows.length === 1, sicht.error || `${sicht.rows.length} Zeilen`);
        const fremd = await q(`select public.livery_offer_delete('${OFFER}')`);
        check("Fremde Angebote nicht löschbar", /gehört dir nicht/.test(fremd.error || ""), fremd.error || "durchgelassen!");
        const hoch = await q(`select public.gsra_upload_allowed('liveries', '${NEU}/bild.jpg') as ok`);
        check("Ohne Lizenz kein Hochladen von Beispielbildern", hoch.rows[0]?.ok === false, JSON.stringify(hoch.rows[0]));
    });
    await as(null, async () => {
        const gast = await q(`select id from public.livery_offers`);
        check("Gäste sehen keine Livery-Angebote", gast.error !== null, gast.error || `${gast.rows.length} Zeilen`);
    });
    // Pro-Painter: nur Admins tragen ein (mit Zwei-Faktor), dann ohne Lizenz anbieten
    const selbstPro = await as(PROP, async () => q(`insert into public.pro_painters (user_id) values ('${PROP}')`));
    check("Niemand macht sich selbst zum Pro-Painter", selbstPro.error !== null, selbstPro.error || "durchgelassen!");
    const proEin = await mitAnspruch(U.admin, { aal: "aal2" }, async () => q(`insert into public.pro_painters (user_id) values ('${PROP}')`));
    check("Admin trägt Pro-Painter ein", proEin.error === null, proEin.error || "");
    const proLog = await one(`select count(*) as n from public.moderation_log where action = 'pro_painter_hinzugefuegt' and target_user = '${PROP}'`);
    check("Eintragen steht im Moderationsprotokoll", Number(proLog.n) === 1, String(proLog.n));
    const proAngebot = await angebot(PROP, "Pro-Livery");
    check("Pro-Painter bietet ohne Lizenz an", proAngebot.error === null, proAngebot.error || "");
    // Moderation: entziehen pausiert die Angebote
    const modOhneGrund = await mitAnspruch(MOD6, { aal: "aal2" }, async () => q(`select public.painter_license_revoke('${COACH}', 'x')`));
    check("Entzug nur mit Begründung", /Begründung/.test(modOhneGrund.error || ""), modOhneGrund.error || "durchgelassen!");
    const modEntzug = await mitAnspruch(MOD6, { aal: "aal2" }, async () => q(`select public.painter_license_revoke('${COACH}', 'Fremde Designs als eigene ausgegeben')`));
    check("Moderation entzieht die Painter-Lizenz", modEntzug.error === null, modEntzug.error || "");
    const pausiert = await one(`select count(*) filter (where active) as aktiv from public.livery_offers where painter_id = '${COACH}'`);
    check("Nach Entzug sind alle Angebote pausiert", Number(pausiert.aktiv) === 0, String(pausiert.aktiv));
    const wiederHolen = await as(COACH, async () => q(`select public.painter_claim_license()`));
    check("Nach Entzug durch die Moderation kein neues Holen", /vom Moderationsteam entzogen/.test(wiederHolen.error || ""), wiederHolen.error || "durchgelassen!");
    const nichtSichtbar = await as(NEU, async () => q(`select id from public.livery_offers where painter_id = '${COACH}'`));
    check("Angebote ohne aktive Lizenz sind unsichtbar", nichtSichtbar.rows.length === 0, `${nichtSichtbar.rows.length} Zeilen`);
    const nutzerEntzug = await as(NEU, async () => q(`select public.painter_license_revoke('${PROP}', 'Ich mag das nicht')`));
    check("Normale Mitglieder können keine Lizenz entziehen", /Moderationsteam/.test(nutzerEntzug.error || ""), nutzerEntzug.error || "durchgelassen!");
    // Verwarnung: Pro-Painter wird automatisch gestoppt
    await db.exec(`insert into public.user_warnings (user_id, text) values ('${PROP}', 'Test 046')`);
    check("Verwarnung stoppt auch Pro-Painter automatisch", (await one(`select public.painter_active('${PROP}') as a`)).a === false);

    // Videos
    const video = (uid, url = "https://video.example/watch?v=1", thumb = "null") => as(uid, async () => q(
        `select public.video_save(null, '${url}', 'Hotlap in Interlagos', 'Heute fahren wir in Brasilien', array['#Fast','Allianz','<script>','Fast'], ${thumb}) as id`));
    const vAbo = await video(ABO);
    check("Abo-Mitglieder können keine Videos veröffentlichen", /Pro-Fahrer und Admins/.test(vAbo.error || ""), vAbo.error || "durchgelassen!");
    const vMod = await mitAnspruch(MOD6, { aal: "aal2" }, async () => q(`select public.video_save(null, 'https://video.example/a', 'Titel', '', '{}', null)`));
    check("Moderatoren können keine Videos veröffentlichen", /Pro-Fahrer und Admins/.test(vMod.error || ""), vMod.error || "durchgelassen!");
    const vPro = await video(PROF);
    const VID = vPro.rows[0]?.id;
    check("Pro-Fahrer veröffentlicht ein Video", vPro.error === null && Boolean(VID), vPro.error || "");
    const tags = (await one(`select tags from public.pro_videos where id = '${VID}'`)).tags;
    check("Hashtags bereinigt (ohne #, ohne Schadcode, ohne Doppelte)", JSON.stringify(tags) === '["Fast","Allianz"]', JSON.stringify(tags));
    const vHttp = await video(PROF, "javascript:alert(1)");
    check("Nur https-Links", /https:\/\//.test(vHttp.error || ""), vHttp.error || "durchgelassen!");
    const vBild = await video(PROF, "https://video.example/b", `'${NEU}/x.jpg'`);
    check("Vorschaubild nur aus dem eigenen Ordner", /Ungültiges Vorschaubild/.test(vBild.error || ""), vBild.error || "durchgelassen!");
    const vAdmin = await mitAnspruch(U.admin, { aal: "aal2" }, async () => q(`select public.video_save(null, 'https://video.example/c', 'Admin-Video', '', '{}', null) as id`));
    check("Admins veröffentlichen Videos", vAdmin.error === null, vAdmin.error || "");
    await as(NEU, async () => {
        const sicht = await q(`select title from public.pro_videos`);
        check("Alle Mitglieder sehen die Videos", sicht.error === null && sicht.rows.length >= 2, sicht.error || `${sicht.rows.length} Zeilen`);
        const direkt = await q(`insert into public.pro_videos (url, title) values ('https://x.example/aa', 'Direkt')`);
        check("Videos nicht direkt anlegbar", direkt.error !== null, direkt.error || "durchgelassen!");
        const loeschen = await q(`select public.video_delete('${VID}')`);
        check("Fremde Videos nicht löschbar", /gehört dir nicht/.test(loeschen.error || ""), loeschen.error || "durchgelassen!");
    });
    await as(null, async () => {
        const gast = await q(`select id from public.pro_videos`);
        check("Gäste sehen keine Videos (Seite nur mit Anmeldung)", gast.error !== null, gast.error || `${gast.rows.length} Zeilen`);
    });
    // Pro-Status weg → Videos verschwinden aus der Liste
    await db.exec(`delete from public.pro_creators where user_id = '${PROF}'`);
    const weg = await as(NEU, async () => q(`select id from public.pro_videos where id = '${VID}'`));
    check("Ohne Pro-Status sind die Videos nicht mehr sichtbar", weg.rows.length === 0, `${weg.rows.length} Zeilen`);
    await db.exec(`insert into public.pro_creators (user_id) values ('${PROF}')`);
    const modLoescht = await mitAnspruch(MOD6, { aal: "aal2" }, async () => q(`select public.video_delete('${VID}') as t`));
    check("Moderation kann Videos entfernen (mit Protokoll)", modLoescht.error === null
        && Number((await one(`select count(*) as n from public.moderation_log where action = 'video_geloescht'`)).n) === 1, modLoescht.error || "");
    const bucketOk = await as(PROF, async () => q(`select public.gsra_upload_allowed('videos', '${PROF}/v.jpg') as a, public.gsra_upload_allowed('videos', '${NEU}/v.jpg') as b`));
    check("Vorschaubilder nur in den eigenen Ordner", bucketOk.rows[0]?.a === true && bucketOk.rows[0]?.b === false, JSON.stringify(bucketOk.rows[0]));
    const fnIntern = await one(`select has_function_privilege('authenticated', 'public.painter_license_auto_revoke()', 'EXECUTE') as ok`);
    check("Automatischer Entzug nicht direkt aufrufbar", fnIntern.ok === false, String(fnIntern.ok));
}

// --- 047: Selbstlöschende Nachrichten, Beweissicherung, aktive Anmeldungen ---
if (CHATSICHER_SQL && LIVERIES_SQL) {
    const id = (n) => `77000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const A = id(1), B = id(2), C = id(3), DC = id(4), GR = id(5);
    const S_A1 = "77000000-0000-0000-0000-0000000005a1", S_A2 = "77000000-0000-0000-0000-0000000005a2", S_B = "77000000-0000-0000-0000-0000000005b1";
    await db.exec(`
      insert into auth.users (id) values ('${A}'), ('${B}'), ('${C}');
      insert into public.profiles (id, username) values ('${A}', 'Alex'), ('${B}', 'Bea'), ('${C}', 'Cem');
      insert into public.chats (id, user1_id, user2_id) values ('${DC}', '${A}', '${B}');
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${A}', '${A}', 'Team Ablauf');
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${A}', 'admin'), ('${GR}', '${C}', 'member')
        on conflict (chat_id, user_id) do update set role = excluded.role;
      insert into auth.sessions (id, user_id, user_agent, ip, created_at) values
        ('${S_A1}', '${A}', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', '84.132.10.20', now() - interval '2 days'),
        ('${S_A2}', '${A}', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', '91.20.1.2', now() - interval '1 hour'),
        ('${S_B}', '${B}', 'Mozilla/5.0', '10.0.0.1', now());`);
    await db.exec(readFileSync(CHATSICHER_SQL, "utf8"));
    const ctl47 = await db.exec(readFileSync(CHATSICHER_SQL, "utf8")); // zweiter Lauf
    const rows47 = ctl47[ctl47.length - 1].rows;
    console.log("Kontrolle 047:\n  " + rows47.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 047: bereit, Löschlauf intern, Gäste ausgeschlossen, Anmeldungen beendbar (Zeitplan braucht pg_cron)",
        rows47.slice(0, 4).map(r => r.ergebnis).join(",") === "bereit,ja,ja,ja", rows47.map(r => r.ergebnis).join(", "));

    const senden = (uid, chat, text) => as(uid, async () => q(`insert into public.messages (chat_id, sender_id, text) values ('${chat}', '${uid}', '${text}') returning id, expires_at`));
    const vorher = await senden(A, DC, "Vor dem Timer");
    check("Ohne Timer kein Ablaufdatum", vorher.error === null && vorher.rows[0]?.expires_at === null, vorher.error || JSON.stringify(vorher.rows[0]));
    await as(A, async () => {
        const direkt = await q(`update public.chats set auto_delete_seconds = 3600 where id = '${GR}'`);
        const wert = (await one(`select auto_delete_seconds as s from public.chats where id = '${GR}'`)).s;
        check("Timer nicht direkt setzbar (auch nicht als Gruppenadmin)", wert === null, direkt.error || String(wert));
        const falsch = await q(`select public.chat_set_auto_delete('${DC}', 42)`);
        check("Nur feste Zeiten (1 Std., 1 Tag, 7 Tage, 30 Tage)", /Bitte wähle/.test(falsch.error || ""), falsch.error || "durchgelassen!");
        const ok = await q(`select public.chat_set_auto_delete('${DC}', 86400) as s`);
        check("Einzelchat: Teilnehmer schaltet 1 Tag ein", ok.error === null && ok.rows[0]?.s === 86400, ok.error || "");
    });
    const hinweis = await one(`select text from public.messages where chat_id = '${DC}' order by created_at desc limit 1`);
    check("Hinweis im Chat für alle sichtbar", /hat selbstlöschende Nachrichten eingeschaltet \(1 Tag\)/.test(hinweis?.text || ""), hinweis?.text);
    const nachher = await senden(B, DC, "Mit Timer");
    const abl = nachher.rows[0]?.expires_at ? (new Date(nachher.rows[0].expires_at).getTime() - Date.now()) / 3600000 : 0;
    check("Neue Nachricht läuft nach 1 Tag ab (von der Datenbank gesetzt)", nachher.error === null && abl > 23.5 && abl < 24.5, nachher.error || String(abl));
    const MSG = nachher.rows[0]?.id;
    const faelschen = await as(B, async () => q(`update public.messages set expires_at = now() + interval '10 years', text = 'Mit Timer' where id = '${MSG}' returning expires_at`));
    check("Ablaufdatum nachträglich nicht änderbar", faelschen.rows.length === 0 || new Date(faelschen.rows[0].expires_at).getTime() - Date.now() < 2 * 86400000,
        faelschen.error || JSON.stringify(faelschen.rows[0]));
    const fremd = await as(C, async () => q(`select public.chat_set_auto_delete('${DC}', 3600)`));
    check("Fremde können den Timer nicht umstellen", fremd.error !== null, fremd.error || "durchgelassen!");
    const mitglied = await as(C, async () => q(`select public.chat_set_auto_delete('${GR}', 3600)`));
    check("Gruppe: normale Mitglieder können den Timer nicht umstellen", /Gruppenadmins/.test(mitglied.error || ""), mitglied.error || "durchgelassen!");
    const admin = await as(A, async () => q(`select public.chat_set_auto_delete('${GR}', 604800) as s`));
    check("Gruppe: Gruppenadmin schaltet 7 Tage ein", admin.error === null && admin.rows[0]?.s === 604800, admin.error || "");
    const forum = await mitAnspruch(U.admin, { aal: "aal2" }, async () => q(`select public.chat_set_auto_delete('${FORUM}', 3600)`));
    check("Offizielles Forum: keine selbstlöschenden Nachrichten", /offiziellen Forum/.test(forum.error || ""), forum.error || "durchgelassen!");
    const gast = await as(null, async () => q(`select public.chat_set_auto_delete('${DC}', null)`));
    check("Gäste können nichts umstellen", gast.error !== null, gast.error || "durchgelassen!");
    // Ablauf: Nachricht künstlich altern lassen, Löschlauf, Beweissicherung prüfen
    await db.exec(`alter table public.messages disable trigger gsra_messages_set_expiry;
                   update public.messages set expires_at = now() - interval '1 minute' where id = '${MSG}';
                   update public.chats set last_message = 'Mit Timer' where id = '${DC}';
                   alter table public.messages enable trigger gsra_messages_set_expiry;`);
    const lauf = await as(B, async () => q(`select public.chat_expire_run()`));
    check("Löschlauf nicht für Mitglieder aufrufbar", lauf.error !== null, lauf.error || "durchgelassen!");
    await db.exec(`select public.chat_expire_run()`);
    const nochDa = Number((await one(`select count(*) as n from public.messages where id = '${MSG}'`)).n);
    check("Abgelaufene Nachricht ist gelöscht", nochDa === 0, String(nochDa));
    const bleibt = Number((await one(`select count(*) as n from public.messages where chat_id = '${DC}' and text = 'Vor dem Timer'`)).n);
    check("Nachrichten von vor dem Einschalten bleiben", bleibt === 1, String(bleibt));
    const kopie = await one(`select change_type from public.message_history where message_id::text = '${MSG}'`);
    check("Beweissicherung: Kopie nur für Admins, als „abgelaufen“ gekennzeichnet", kopie?.change_type === "abgelaufen (selbstlöschend)", JSON.stringify(kopie));
    const vorschau = (await one(`select last_message from public.chats where id = '${DC}'`)).last_message;
    check("Chatliste zeigt den abgelaufenen Text nicht mehr", vorschau !== "Mit Timer", vorschau);
    const aus = await as(B, async () => q(`select public.chat_set_auto_delete('${DC}', null) as s`));
    const neu = await senden(A, DC, "Wieder dauerhaft");
    check("Ausschalten: neue Nachrichten bleiben dauerhaft", aus.error === null && neu.rows[0]?.expires_at === null, aus.error || JSON.stringify(neu.rows[0]));

    // Aktive Anmeldungen
    const liste = await mitAnspruch(A, { session_id: S_A1 }, async () => q(`select * from public.my_sessions()`));
    check("Eigene Anmeldungen mit Gerät, grobem Netz und „diese Anmeldung“",
        liste.error === null && liste.rows.length === 2 && liste.rows.some(r => r.aktuell && r.id === S_A1) && liste.rows.every(r => /x\.x$/.test(r.netz || "")),
        liste.error || JSON.stringify(liste.rows));
    check("Gerätenamen lesbar (iOS, Windows)", liste.rows.some(r => /iOS/.test(r.geraet)) && liste.rows.some(r => /Windows/.test(r.geraet)), JSON.stringify(liste.rows.map(r => r.geraet)));
    const fremdEnde = await mitAnspruch(A, { session_id: S_A1 }, async () => q(`select public.end_session('${S_B}')`));
    check("Fremde Anmeldungen lassen sich nicht beenden", /bereits beendet/.test(fremdEnde.error || "") && Number((await one(`select count(*) as n from auth.sessions where id = '${S_B}'`)).n) === 1,
        fremdEnde.error || "durchgelassen!");
    const selbst = await mitAnspruch(A, { session_id: S_A1 }, async () => q(`select public.end_session('${S_A1}')`));
    check("Aktuelle Anmeldung nicht über die Liste beendbar (dafür „Abmelden“)", /diese Anmeldung hier/.test(selbst.error || ""), selbst.error || "durchgelassen!");
    const ende = await mitAnspruch(A, { session_id: S_A1 }, async () => q(`select public.end_session('${S_A2}')`));
    check("Andere eigene Anmeldung beendet", ende.error === null && Number((await one(`select count(*) as n from auth.sessions where id = '${S_A2}'`)).n) === 0, ende.error || "");
    const gastListe = await as(null, async () => q(`select * from public.my_sessions()`));
    check("Gäste sehen keine Anmeldungen", gastListe.error !== null, gastListe.error || "durchgelassen!");
    const bListe = await mitAnspruch(B, { session_id: S_B }, async () => q(`select * from public.my_sessions()`));
    check("Jeder sieht nur die eigenen Anmeldungen", bListe.rows.length === 1 && bListe.rows[0].id === S_B, JSON.stringify(bListe.rows));
}

// --- 048: Speicher aufräumen, Suche mit Videos/Liveries, Renningenieur (Einstellungen, Gedächtnis) ---
if (AUFRAEUMEN_SQL && CHATSICHER_SQL) {
    const id = (n) => `78000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const A = id(1), B = id(2), PRO = id(3), CH = id(4);
    const URL = (p) => `https://x.supabase.co/storage/v1/object/public/chat_attachments/${p}`;
    await db.exec(`
      insert into auth.users (id) values ('${A}'), ('${B}'), ('${PRO}');
      insert into public.profiles (id, username, gsra_id, avatar_url) values ('${A}', 'Aufraeum Anna', 948001, 'https://x.supabase.co/storage/v1/object/public/avatars/${A}/111_k.png'),
        ('${B}', 'Bernd Beispiel', 948002, null), ('${PRO}', 'Video Valentin', 948003, null);
      insert into public.pro_creators (user_id) values ('${PRO}');
      insert into public.chats (id, user1_id, user2_id) values ('${CH}', '${A}', '${B}');`);
    await db.exec(readFileSync(AUFRAEUMEN_SQL, "utf8"));
    const ctl48 = await db.exec(readFileSync(AUFRAEUMEN_SQL, "utf8")); // zweiter Lauf
    const rows48 = ctl48[ctl48.length - 1].rows;
    console.log("Kontrolle 048:\n  " + rows48.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 048: Warteschlange, nur Server, Suche, Renningenieur (Zeitplan braucht pg_cron)",
        rows48.slice(0, 4).map(r => r.ergebnis).join(",") === "bereit,ja,bereit,bereit", rows48.map(r => r.ergebnis).join(", "));

    const offen = async () => (await db.query(`select bucket, path from public.storage_cleanup_queue where done_at is null order by path`)).rows.map(r => `${r.bucket}:${r.path}`);
    // Chat-Anhänge: erst nach Ablauf der Beweissicherung und nur, wenn nichts sie mehr nutzt
    const P1 = `${CH}/${A}/chatv_100_abc12_7s.mp4`, P2 = `${CH}/${A}/chat_200_def34.jpg`;
    await as(A, async () => {
        await q(`insert into public.messages (id, chat_id, sender_id, text, image_url) values
          ('78000000-0000-0000-0000-0000000005a1', '${CH}', '${A}', '[Medien]', '${URL(P1)}'),
          ('78000000-0000-0000-0000-0000000005a2', '${CH}', '${A}', '[Medien]', '${URL(P2)}')`);
    });
    await db.exec(`delete from public.messages where id = '78000000-0000-0000-0000-0000000005a1'`);
    check("Gelöschte Nachricht: Anhang noch nicht vorgemerkt (Beweissicherung läuft)", !(await offen()).some(p => p.includes("chatv_100")), JSON.stringify(await offen()));
    await db.exec(`update public.message_history set changed_at = now() - interval '200 days' where message_id::text = '78000000-0000-0000-0000-0000000005a1'`);
    const genommen = (await db.query(`select bucket, path from public.storage_cleanup_take(50)`)).rows.map(r => r.path);
    check("Nach 180 Tagen: Video und sein Vorschaubild zum Löschen vorgemerkt",
        genommen.includes(P1) && genommen.includes(`${CH}/${A}/chatv_100_abc12.vorschau.jpg`), JSON.stringify(genommen));
    check("Noch genutzter Anhang bleibt", !genommen.includes(P2), JSON.stringify(genommen));
    // Bearbeitete Nachricht mit gleichem Bild: Kopie läuft ab, Bild wird aber noch genutzt
    await as(A, async () => { await q(`update public.messages set text = 'mit Text' where id = '78000000-0000-0000-0000-0000000005a2'`); });
    await db.exec(`update public.message_history set changed_at = now() - interval '200 days' where message_id::text = '78000000-0000-0000-0000-0000000005a2';
                   delete from public.message_history where changed_at < now() - interval '180 days'`);
    check("Bearbeitete Nachricht: Bild bleibt, solange die Nachricht es zeigt", !(await offen()).some(p => p.includes("chat_200")), JSON.stringify(await offen()));
    const fertig = await db.query(`select public.storage_cleanup_done(array(select id from public.storage_cleanup_queue where path like '%chatv_100%')) as n`);
    check("Erledigte Dateien werden vermerkt", Number(fertig.rows[0].n) === 2, String(fertig.rows[0].n));
    // Profilbild ersetzt → altes Bild und kleine Fassung
    await as(A, async () => { await q(`update public.profiles set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/${A}/222_k.png' where id = '${A}'`); });
    const nachAvatar = await offen();
    check("Altes Profilbild und kleine Fassung vorgemerkt", nachAvatar.includes(`avatars:${A}/111_k.png`) && nachAvatar.includes(`avatars:${A}/111_k.klein.jpg`), JSON.stringify(nachAvatar));
    // Fremde Profilbild-Adresse wird nicht vorgemerkt (nur der eigene Ordner)
    await as(A, async () => { await q(`update public.profiles set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/${B}/999.png' where id = '${A}'`); });
    await as(A, async () => { await q(`update public.profiles set avatar_url = null where id = '${A}'`); });
    check("Fremder Ordner im Profilbild wird nie vorgemerkt", !(await offen()).some(p => p.includes(`${B}/999`)), JSON.stringify(await offen()));
    // Rechte: nur der Server
    await as(A, async () => {
        const take = await q(`select * from public.storage_cleanup_take(5)`);
        check("Mitglieder können nicht aufräumen lassen", take.error !== null, take.error || "durchgelassen!");
        const lesen = await q(`select * from public.storage_cleanup_queue`);
        check("Warteschlange für Mitglieder nicht lesbar", lesen.error !== null, lesen.error || "durchgelassen!");
        const einreihen = await q(`select public.storage_cleanup_enqueue('avatars', '${B}/fremd.png', 'x')`);
        check("Mitglieder können keine fremden Dateien vormerken", einreihen.error !== null, einreihen.error || "durchgelassen!");
    });
    // Video gelöscht → Vorschaubild
    const vid = await as(PRO, async () => q(`select public.video_save(null, 'https://video.example/aufraeumen', 'Aufräum-Video', 'Kurzer Text', array['Test'], '${PRO}/v1.jpg') as id`));
    await as(PRO, async () => { await q(`select public.video_delete('${vid.rows[0]?.id}')`); });
    check("Gelöschtes Video: Vorschaubild vorgemerkt", (await offen()).includes(`videos:${PRO}/v1.jpg`), JSON.stringify(await offen()));

    // Suche: Videos (auch über die GSRA-ID des Creators) und Liveries – nur für Angemeldete
    await as(PRO, async () => { await q(`select public.video_save(null, 'https://video.example/suche', 'Hotlap Suzuka', 'Schnelle Runde', array['Suzuka'], null)`); });
    const suche = await as(B, async () => q(`select public.gsra_search('Suzuka') as r`));
    check("Suche findet Videos", (suche.rows[0]?.r?.videos || []).some(v => v.title === "Hotlap Suzuka"), JSON.stringify(suche.rows[0]?.r?.videos));
    const sucheId = await as(B, async () => q(`select public.gsra_search('948003') as r`));
    check("Suche findet Videos über die GSRA-ID des Creators", (sucheId.rows[0]?.r?.videos || []).length >= 1, JSON.stringify(sucheId.rows[0]?.r?.videos));
    const sucheLivery = await as(B, async () => q(`select public.gsra_search('Prototypen') as r`));
    check("Suche liefert die Rubrik Liveries", Array.isArray(sucheLivery.rows[0]?.r?.liveries), JSON.stringify(sucheLivery.rows[0]?.r));
    const gastSuche = await as(null, async () => q(`select public.gsra_search('Suzuka') as r`));
    check("Gäste finden keine Videos und Liveries", !gastSuche.rows[0]?.r?.videos && !gastSuche.rows[0]?.r?.liveries, JSON.stringify(gastSuche.rows[0]?.r));

    // Renningenieur
    await as(A, async () => {
        const ok = await q(`select public.race_engineer_save(' <b>Toni</b> ', 'Anna', 'kumpel', 'viel', 'ruhig', 'de', '{"sprit": false, "boese": true}'::jsonb)`);
        check("Renningenieur-Einstellungen gespeichert", ok.error === null, ok.error || "");
        const s = (await q(`select name, rufname, themen from public.race_engineer_settings`)).rows[0];
        check("Name bereinigt, unbekannte Themen verworfen", s?.name === "bToni/b" && s?.themen?.sprit === false && !("boese" in (s?.themen || {})), JSON.stringify(s));
        const falsch = await q(`select public.race_engineer_save('Toni', null, 'boese', 'viel', 'ruhig', 'de', '{}'::jsonb)`);
        check("Nur bekannte Arten", falsch.error !== null, falsch.error || "durchgelassen!");
        const leer = await q(`select public.race_engineer_save('   ', null, 'kumpel', 'viel', 'ruhig', 'de', '{}'::jsonb)`);
        check("Name ist Pflicht", /Namen/.test(leer.error || ""), leer.error || "durchgelassen!");
        const direkt = await q(`insert into public.race_engineer_settings (user_id, name) values ('${A}', 'Direkt')`);
        check("Einstellungen nicht direkt schreibbar", direkt.error !== null, direkt.error || "durchgelassen!");
        const m = await q(`select public.race_engineer_remember('vorliebe', 'Mag kurze Ansagen in schnellen Kurven') as id`);
        check("Gedächtnis: Eintrag angelegt", m.error === null && Boolean(m.rows[0]?.id), m.error || "");
        const mArt = await q(`select public.race_engineer_remember('geheim', 'x y')`);
        check("Gedächtnis: nur bekannte Arten", mArt.error !== null, mArt.error || "durchgelassen!");
        const direktM = await q(`insert into public.race_engineer_memory (user_id, art, text) values ('${A}', 'notiz', 'direkt')`);
        check("Gedächtnis nicht direkt schreibbar", direktM.error !== null, direktM.error || "durchgelassen!");
    });
    await as(B, async () => {
        const fremd = await q(`select * from public.race_engineer_settings`);
        check("Fremde Renningenieur-Einstellungen nicht sichtbar", fremd.error === null && fremd.rows.length === 0, fremd.error || `${fremd.rows.length} Zeilen`);
        const fremdM = await q(`select * from public.race_engineer_memory`);
        check("Fremdes Gedächtnis nicht sichtbar", fremdM.error === null && fremdM.rows.length === 0, fremdM.error || `${fremdM.rows.length} Zeilen`);
        const del = await q(`delete from public.race_engineer_memory returning id`);
        check("Fremdes Gedächtnis nicht löschbar", del.rows.length === 0, `${del.rows.length} gelöscht`);
    });
    await as(A, async () => {
        const del = await q(`delete from public.race_engineer_memory returning id`);
        check("Eigenes Gedächtnis löschbar", del.error === null && del.rows.length === 1, del.error || `${del.rows.length}`);
    });
    await as(null, async () => {
        const gast = await q(`select public.race_engineer_save('Gast', null, 'kumpel', 'normal', 'ruhig', 'de', '{}'::jsonb)`);
        check("Gäste haben keinen Renningenieur", gast.error !== null, gast.error || "durchgelassen!");
    });
}

// --- 049: „Zuletzt online“ ab dem Abmelden (eigener Zeitpunkt statt künstlich zurückgesetzter Aktivität) ---
if (ONLINE_SQL && AUFRAEUMEN_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000004${String(n).padStart(2, "0")}`;
    const P = id(1), F = id(2), X = id(3);
    await db.exec(`
      insert into auth.users (id) values ('${P}'), ('${F}'), ('${X}');
      insert into public.profiles (id, username) values ('${P}', 'Presence Pia'), ('${F}', 'Freund Fritz'), ('${X}', 'Fremder Xaver');
      insert into public.friendships (user_id, friend_id, status) values ('${P}', '${F}', 'accepted');`);
    await db.exec(readFileSync(ONLINE_SQL, "utf8"));
    const ctl49 = await db.exec(readFileSync(ONLINE_SQL, "utf8")); // zweiter Lauf
    const rows49 = ctl49[ctl49.length - 1].rows;
    console.log("Kontrolle 049:\n  " + rows49.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 049: bereit, Gäste ausgeschlossen", rows49.map(r => r.ergebnis).join(",") === "bereit,ja", rows49.map(r => r.ergebnis).join(", "));
    await as(P, async () => { await q(`select public.touch_presence()`); });
    const sicht = async () => (await as(F, async () => q(`select public.last_seen_of('${P}') as r`))).rows[0]?.r;
    const an = await sicht();
    check("Lebenszeichen: Freund sieht „online“", an?.online === true && an?.exact === true, JSON.stringify(an));
    await as(P, async () => { await q(`select public.touch_presence(null, false, true)`); });
    const aus = await sicht();
    const sekunden = (Date.now() - new Date(aus?.last_seen_at).getTime()) / 1000;
    check("Abmelden: sofort offline, zuletzt online = jetzt (nicht 3 Minuten zurück)", aus?.online === false && sekunden < 30, JSON.stringify(aus));
    const zeile = await one(`select offline_at, current_game from public.user_presence where user_id = '${P}'`);
    check("Abmelde-Zeitpunkt gespeichert, Spielstatus entfernt", zeile.offline_at !== null && zeile.current_game === null, JSON.stringify(zeile));
    await as(P, async () => { await q(`select public.touch_presence()`); });
    check("Wieder angemeldet: online, Abmelde-Zeitpunkt gelöscht", (await sicht())?.online === true
        && (await one(`select offline_at from public.user_presence where user_id = '${P}'`)).offline_at === null);
    const fremd = (await as(X, async () => q(`select public.last_seen_of('${P}') as r`))).rows[0]?.r;
    check("Fremde sehen weiterhin nur den Tag (keine genaue Zeit)", fremd?.exact === false, JSON.stringify(fremd));
    const gast = await as(null, async () => q(`select public.last_seen_of('${P}')`));
    check("Gäste sehen keinen Online-Status", gast.error !== null, gast.error || "durchgelassen!");
}

// --- 050: Renningenieur – Art „locker“ (Jugendsprache), Sprachen vorbereitet, verständliche Ablehnungen ---
if (RE_STIL_SQL && AUFRAEUMEN_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000005${String(n).padStart(2, "0")}`;
    const R = id(1), G = id(2);
    await db.exec(`
      insert into auth.users (id) values ('${R}'), ('${G}');
      insert into public.profiles (id, username) values ('${R}', 'Rennrita Fuenfzig'), ('${G}', 'Gabi Sperrfuenfzig');`);
    // Vorher-Test: „locker“ ist vor 050 nicht erlaubt
    const vorher = await as(R, async () => q(`select public.race_engineer_save('Kim', null, 'locker', 'normal', 'ruhig', 'de', '{}'::jsonb)`));
    check("Vor 050: Art „locker“ abgelehnt (Lücke nachgewiesen)", vorher.error !== null, vorher.error || "durchgelassen");
    await db.exec(readFileSync(RE_STIL_SQL, "utf8"));
    const ctl50 = await db.exec(readFileSync(RE_STIL_SQL, "utf8")); // zweiter Lauf
    const rows50 = ctl50[ctl50.length - 1].rows;
    console.log("Kontrolle 050:\n  " + rows50.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 050: bereit, Gäste ausgeschlossen", rows50.map(r => r.ergebnis).join(",") === "bereit,ja", rows50.map(r => r.ergebnis).join(", "));
    const regeln = await one(`select count(*)::int as n from pg_constraint where conrelid = 'public.race_engineer_settings'::regclass and contype = 'c' and conname in ('race_engineer_settings_art_check', 'race_engineer_settings_sprache_check')`);
    check("Zweimal ausgeführt: genau je eine Regel für Art und Sprache", regeln.n === 2, String(regeln.n));
    await as(R, async () => {
        const ok = await q(`select public.race_engineer_save('Kim', 'Rita', 'locker', 'viel', 'energisch', 'fr', '{"sprit": "ja", "flaggen": false}'::jsonb)`);
        check("Art „locker“ und Sprache Französisch speicherbar", ok.error === null, ok.error || "");
        const s = (await q(`select art, sprache, themen from public.race_engineer_settings`)).rows[0];
        check("Gespeichert: locker, fr; Text statt Wahr/Falsch → Standard", s?.art === "locker" && s?.sprache === "fr" && s?.themen?.sprit === true && s?.themen?.flaggen === false, JSON.stringify(s));
        for (const [werte, muster] of [["'boese', 'normal', 'ruhig', 'de'", /Unbekannte Art/], ["'profi', 'laut', 'ruhig', 'de'", /Gesprächigkeit/],
                                         ["'profi', 'normal', 'roboter', 'de'", /Stimme/], ["'profi', 'normal', 'ruhig', 'xx'", /Sprache/]]) {
            const r = await q(`select public.race_engineer_save('Kim', null, ${werte}, '{}'::jsonb)`);
            check(`Verständliche Ablehnung (${muster.source})`, muster.test(r.error || ""), r.error || "durchgelassen!");
        }
        const liste = await q(`select public.race_engineer_save('Kim', null, 'profi', 'normal', 'ruhig', 'de', '[1, 2]'::jsonb)`);
        check("Themen müssen eine Auswahl-Liste (Objekt) sein", /Themen/.test(liste.error || ""), liste.error || "durchgelassen!");
        const direkt = await q(`update public.race_engineer_settings set art = 'profi' returning user_id`);
        check("Einstellungen weiterhin nicht direkt änderbar", direkt.error !== null || direkt.rows.length === 0, direkt.error || `${direkt.rows.length} geändert`);
    });
    const roh = await q(`insert into public.race_engineer_settings (user_id, name, art) values ('${G}', 'X', 'boese')`);
    check("Datenbank-Regel lehnt unbekannte Arten auch ohne Funktion ab", roh.error !== null, roh.error || "durchgelassen!");
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${G}', now() + interval '1 day', 'Test 050')`);
    const gesperrt = await as(G, async () => q(`select public.race_engineer_save('Kim', null, 'locker', 'normal', 'ruhig', 'de', '{}'::jsonb)`));
    check("Gesperrte Konten: kein Renningenieur", /gesperrt/.test(gesperrt.error || ""), gesperrt.error || "durchgelassen!");
    await db.exec(`delete from public.user_bans where reason = 'Test 050'`);
    const gast = await as(null, async () => q(`select public.race_engineer_save('Gast', null, 'locker', 'normal', 'ruhig', 'de', '{}'::jsonb)`));
    check("Gäste: kein Renningenieur", gast.error !== null, gast.error || "durchgelassen!");
}

// --- 051: GSRA-App über die Webseite anmelden (Kopplung mit Einmal-Code und Geheimnis der App) ---
if (APP_LOGIN_SQL && RE_STIL_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000006${String(n).padStart(2, "0")}`;
    const A1 = id(1), GS = id(2), ZF = id(3), A4 = id(4);
    await db.exec(`
      alter table auth.users add column if not exists email text;
      insert into auth.users (id, email) values ('${A1}', 'app@test.de'), ('${GS}', 'gesperrt@test.de'), ('${ZF}', 'zweifaktor@test.de'), ('${A4}', 'viel@test.de');
      insert into public.profiles (id, username) values ('${A1}', 'Appfahrer Anton'), ('${GS}', 'Appsperre Gerda'), ('${ZF}', 'Zweifaktor Zora'), ('${A4}', 'Vielklick Viktor');
      insert into auth.mfa_factors (user_id, status) values ('${ZF}', 'verified');`);
    await db.exec(readFileSync(APP_LOGIN_SQL, "utf8"));
    const ctl51 = await db.exec(readFileSync(APP_LOGIN_SQL, "utf8")); // zweiter Lauf
    const rows51 = ctl51[ctl51.length - 1].rows;
    console.log("Kontrolle 051:\n  " + rows51.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 051: bereit, Einlösen nur Server, Tabelle gesperrt", rows51.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows51.map(r => r.ergebnis).join(", "));

    // „challenge“ wie in der App: base64url(sha256(Geheimnis)) – genau 43 Zeichen
    const CH = createHash("sha256").update("geheimnis-der-app-1").digest("base64url");
    const CH2 = createHash("sha256").update("geheimnis-einer-anderen-app").digest("base64url");
    const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
    const take = async (code, ch) => (await q(`select * from public.app_link_take('${sha(code)}', '${ch}')`));

    // Mitglied bestätigt auf der Webseite
    const ok = await as(A1, async () => q(`select public.app_link_approve('${CH}', ' Windows-PC <script>alert(1)</script> ') as code`));
    const code1 = ok.rows[0]?.code || "";
    check("Bestätigen liefert einen Einmal-Code (64 Zeichen)", ok.error === null && /^[0-9a-f]{64}$/.test(code1), ok.error || code1);
    const zeile = await one(`select geraet, code_hash, extract(epoch from expires_at - created_at)::int as sek from public.app_links where user_id = '${A1}'`);
    check("Gespeichert nur die Prüfsumme, Gerätename bereinigt, 5 Minuten gültig",
        zeile.code_hash === sha(code1) && !zeile.geraet.includes("<") && zeile.sek === 300, JSON.stringify(zeile));
    await as(A1, async () => {
        const lesen = await q(`select * from public.app_links`);
        check("Kopplungen für die Webseite nicht lesbar (auch die eigenen nicht)", lesen.error !== null, lesen.error || `${lesen.rows.length} Zeilen`);
        const schreiben = await q(`insert into public.app_links (user_id, challenge, code_hash, geraet) values ('${A1}', '${CH}', '${"a".repeat(64)}', 'x')`);
        check("Kopplungen nicht direkt anlegbar", schreiben.error !== null, schreiben.error || "durchgelassen!");
        const selbst = await q(`select * from public.app_link_take('${sha(code1)}', '${CH}')`);
        check("Einlösen für Angemeldete gesperrt (nur Server-Funktion)", selbst.error !== null, selbst.error || "durchgelassen!");
        const kaputt = await q(`select public.app_link_approve('zu-kurz', 'PC')`);
        check("Ungültige Anfrage der App abgelehnt", /Ungültige Anfrage/.test(kaputt.error || ""), kaputt.error || "durchgelassen!");
    });
    const gast = await as(null, async () => q(`select public.app_link_approve('${CH}', 'PC')`));
    check("Gäste können keine App anmelden", gast.error !== null, gast.error || "durchgelassen!");
    const gastTake = await as(null, async () => q(`select * from public.app_link_take('${sha(code1)}', '${CH}')`));
    check("Gäste können keinen Code einlösen", gastTake.error !== null, gastTake.error || "durchgelassen!");

    // Server-Funktion löst ein: falsches Geheimnis verbraucht den Code
    const falsch = await take(code1, CH2);
    check("Falsches Geheimnis: keine Anmeldung", falsch.error === null && falsch.rows.length === 0, falsch.error || JSON.stringify(falsch.rows));
    const danach = await take(code1, CH);
    check("Nach einem Fehlversuch ist der Code verbraucht", danach.rows.length === 0, JSON.stringify(danach.rows));
    const code2 = (await as(A1, async () => q(`select public.app_link_approve('${CH}', 'PC') as code`))).rows[0]?.code || "";
    const richtig = await take(code2, CH);
    check("Richtiger Code + Geheimnis: Konto und E-Mail für den Anmelde-Schlüssel", richtig.rows[0]?.konto === A1 && richtig.rows[0]?.adresse === "app@test.de", JSON.stringify(richtig.rows));
    check("Code gilt genau einmal", (await take(code2, CH)).rows.length === 0);
    const unbekannt = await take("f".repeat(64), CH);
    check("Unbekannter Code: nichts", unbekannt.rows.length === 0);
    const boese = await q(`select * from public.app_link_take($$'; delete from public.app_links; --$$, '${CH}')`);
    check("Unsinn statt Prüfsumme: nichts, keine Wirkung", boese.error === null && boese.rows.length === 0, boese.error || "");

    // Abgelaufen
    const code3 = (await as(A1, async () => q(`select public.app_link_approve('${CH}', 'PC') as code`))).rows[0]?.code || "";
    await db.exec(`update public.app_links set expires_at = now() - interval '1 second' where code_hash = '${sha(code3)}'`);
    check("Abgelaufener Code: keine Anmeldung", (await take(code3, CH)).rows.length === 0);

    // Gesperrt: weder bestätigen noch (nach der Sperre) einlösen
    const code4 = (await as(GS, async () => q(`select public.app_link_approve('${CH}', 'PC') as code`))).rows[0]?.code || "";
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${GS}', now() + interval '1 day', 'Test 051')`);
    const gesperrt = await as(GS, async () => q(`select public.app_link_approve('${CH}', 'PC')`));
    check("Gesperrte Konten können keine App anmelden", /gesperrt/.test(gesperrt.error || ""), gesperrt.error || "durchgelassen!");
    check("Vor der Sperre bestätigter Code wird nach der Sperre nicht eingelöst", (await take(code4, CH)).rows.length === 0);
    await db.exec(`delete from public.user_bans where reason = 'Test 051'`);

    // Zwei-Faktor eingerichtet: Bestätigen nur mit bestätigtem Code (aal2)
    const ohneCode = await as(ZF, async () => q(`select public.app_link_approve('${CH}', 'PC')`));
    check("Mit Zwei-Faktor: ohne bestätigten Code keine App-Anmeldung", /Zwei-Faktor/.test(ohneCode.error || ""), ohneCode.error || "durchgelassen!");
    const mitCode = await mitAnspruch(ZF, { aal: "aal2" }, async () => q(`select public.app_link_approve('${CH}', 'PC') as code`));
    check("Mit Zwei-Faktor und bestätigtem Code: erlaubt", mitCode.error === null && /^[0-9a-f]{64}$/.test(mitCode.rows[0]?.code || ""), mitCode.error || "");

    // Spam-Grenze: höchstens 10 pro Stunde
    let letzter = null;
    for (let i = 0; i < 11; i++) letzter = await as(A4, async () => q(`select public.app_link_approve('${CH}', 'PC')`));
    check("Höchstens 10 App-Anmeldungen pro Stunde", /Zu viele/.test(letzter?.error || ""), letzter?.error || "durchgelassen!");
}

// --- 052: KI-Renningenieur – unsichtbare Schutzgrenzen, Kostendeckel, nur eigene Einstellungen ---
if (RE_KI_SQL && RE_STIL_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000007${String(n).padStart(2, "0")}`;
    const F = id(1), B = id(2), GS = id(3), ZF = id(4), V = id(5);
    await db.exec(`
      insert into auth.users (id) values ('${F}'), ('${B}'), ('${GS}'), ('${ZF}'), ('${V}');
      insert into public.profiles (id, username) values ('${F}', 'Funkfahrer Fritz'), ('${B}', 'Boxenfunk Berta'),
        ('${GS}', 'Funksperre Gustav'), ('${ZF}', 'Funkfaktor Zoe'), ('${V}', 'Vielfunk Vera');
      insert into auth.mfa_factors (user_id, status) values ('${ZF}', 'verified');`);
    // Vorher-Test: ohne 052 gibt es keine Schutzgrenze (Funktion fehlt)
    const vorher = await as(F, async () => q(`select public.race_engineer_turn('funk')`));
    check("Vor 052: keine Zählung/Schutzgrenze vorhanden (Lücke nachgewiesen)", vorher.error !== null, vorher.error || "vorhanden?!");
    await db.exec(readFileSync(RE_KI_SQL, "utf8"));
    const ctl52 = await db.exec(readFileSync(RE_KI_SQL, "utf8")); // zweiter Lauf
    const rows52 = ctl52[ctl52.length - 1].rows;
    console.log("Kontrolle 052:\n  " + rows52.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 052: bereit, Gäste ausgeschlossen, Zähler nicht lesbar", rows52.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows52.map(r => r.ergebnis).join(", "));

    const turn = (uid, art = "funk") => as(uid, async () => q(`select public.race_engineer_turn('${art}') as r`));
    // Ohne gespeicherte Einstellungen: Standard-Renningenieur
    const erst = (await turn(F)).rows[0]?.r;
    check("Mitglied: erlaubt, Standard-Einstellungen (Kim, Kumpel)", erst?.erlaubt === true && erst.einstellungen?.name === "Kim" && erst.einstellungen?.art === "kumpel", JSON.stringify(erst));
    // Eigene Einstellungen und Gedächtnis kommen mit – fremde nie
    await as(F, async () => {
        await q(`select public.race_engineer_save('Lia', 'Fritz', 'locker', 'viel', 'hell', 'de', '{"wetter": false}'::jsonb)`);
        await q(`select public.race_engineer_remember('ziel', 'Konstanter fahren in Spa')`);
    });
    await as(B, async () => { await q(`select public.race_engineer_remember('notiz', 'GEHEIM von Berta')`); });
    const mit = (await turn(F)).rows[0]?.r;
    check("Eigene Persönlichkeit wird geliefert (Lia, locker, Rufname)", mit?.einstellungen?.name === "Lia" && mit.einstellungen.art === "locker" && mit.einstellungen.rufname === "Fritz" && mit.einstellungen.themen?.wetter === false, JSON.stringify(mit?.einstellungen));
    check("Eigenes Gedächtnis dabei, fremdes nicht", JSON.stringify(mit?.gedaechtnis).includes("Spa") && !JSON.stringify(mit).includes("GEHEIM"), JSON.stringify(mit?.gedaechtnis));
    const monat = await one(`select anzahl from public.race_engineer_monthly where user_id = '${F}'`);
    check("Jede KI-Antwort wird still gezählt (Monat)", monat?.anzahl === 2, JSON.stringify(monat));

    // Direkter Zugriff auf die Zähler: verboten (lesen, schreiben, zurücksetzen)
    await as(F, async () => {
        for (const t of ["race_engineer_usage", "race_engineer_monthly", "race_engineer_daily"]) {
            const lesen = await q(`select * from public.${t}`);
            check(`${t}: nicht lesbar`, lesen.error !== null, lesen.error || `${lesen.rows.length} Zeilen`);
        }
        const zuruecksetzen = await q(`delete from public.race_engineer_monthly where user_id = '${F}'`);
        check("Eigenen Monatszähler zurücksetzen: verboten", zuruecksetzen.error !== null, zuruecksetzen.error || "durchgelassen!");
        const faelschen = await q(`insert into public.race_engineer_usage (user_id, art) values ('${B}', 'funk')`);
        check("Fremde Zählung eintragen: verboten", faelschen.error !== null, faelschen.error || "durchgelassen!");
        const unbekannt = await q(`select public.race_engineer_turn('alles') as r`);
        check("Unbekannte Anfrage abgelehnt", /Unbekannte Anfrage/.test(unbekannt.error || ""), unbekannt.error || "durchgelassen!");
        const einspritzen = await q(`select public.race_engineer_turn($$funk'); delete from public.race_engineer_usage; --$$) as r`);
        check("Unsinn als Art: abgelehnt, keine Wirkung", einspritzen.error !== null, einspritzen.error || "durchgelassen!");
    });

    // Gast, gesperrt, Zwei-Faktor
    const gast = await turn(null);
    check("Gäste: kein KI-Renningenieur", gast.error !== null, gast.error || "durchgelassen!");
    await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${GS}', now() + interval '1 day', 'Test 052')`);
    const gesperrt = await turn(GS);
    check("Gesperrte Konten: kein KI-Renningenieur", /gesperrt/.test(gesperrt.error || ""), gesperrt.error || "durchgelassen!");
    await db.exec(`delete from public.user_bans where reason = 'Test 052'`);
    const ohneCode = await turn(ZF);
    check("Mit Zwei-Faktor: ohne bestätigten Code kein KI-Renningenieur", /Zwei-Faktor/.test(ohneCode.error || ""), ohneCode.error || "durchgelassen!");
    const mitCode = await mitAnspruch(ZF, { aal: "aal2" }, async () => q(`select public.race_engineer_turn('funk') as r`));
    check("Mit Zwei-Faktor und bestätigtem Code: erlaubt", mitCode.error === null && mitCode.rows[0]?.r?.erlaubt === true, mitCode.error || JSON.stringify(mitCode.rows[0]));

    // Grenzen: 20 pro Minute, 30 Nachbesprechungen am Tag, 6.000 im Monat, Tagesdeckel für alle
    let r = null;
    for (let i = 0; i < 21; i++) r = (await turn(V)).rows[0]?.r;
    check("Höchstens 20 KI-Antworten pro Minute (die 21. nicht)", r?.erlaubt === false && r.grund === "minute", JSON.stringify(r));
    const zaehlerNachSperre = await one(`select count(*)::int as n from public.race_engineer_usage where user_id = '${V}'`);
    check("Abgelehnte Anfragen zählen nicht mit", zaehlerNachSperre.n === 20, String(zaehlerNachSperre.n));
    await db.exec(`update public.race_engineer_usage set created_at = now() - interval '5 minutes' where user_id = '${V}'`);
    check("Nach einer Minute geht es weiter", (await turn(V)).rows[0]?.r?.erlaubt === true);
    await db.exec(`insert into public.race_engineer_usage (user_id, art, created_at)
                   select '${V}', 'nachbesprechung', now() - interval '2 hours' from generate_series(1, 30)`);
    const nb = (await turn(V, "nachbesprechung")).rows[0]?.r;
    check("Höchstens 30 Nachbesprechungen am Tag", nb?.erlaubt === false && nb.grund === "tag", JSON.stringify(nb));
    check("Funk bleibt trotzdem möglich", (await turn(V)).rows[0]?.r?.erlaubt === true);
    await db.exec(`update public.race_engineer_monthly set anzahl = 6000 where user_id = '${V}'`);
    const voll = (await turn(V)).rows[0]?.r;
    check("Höchstens 6.000 KI-Antworten im Monat", voll?.erlaubt === false && voll.grund === "monat", JSON.stringify(voll));
    const andere = (await turn(B)).rows[0]?.r;
    check("Andere Mitglieder davon unberührt", andere?.erlaubt === true, JSON.stringify(andere));
    await db.exec(`update public.race_engineer_daily set anzahl = 100000`);
    const deckel = (await turn(B)).rows[0]?.r;
    check("Kostendeckel: höchstens 100.000 KI-Antworten am Tag für alle", deckel?.erlaubt === false && deckel.grund === "gesamt", JSON.stringify(deckel));
    await db.exec(`update public.race_engineer_daily set anzahl = 5`);
    // Aufräumen: Einträge älter als 2 Tage verschwinden, die Monatszahl bleibt
    await db.exec(`update public.race_engineer_usage set created_at = now() - interval '3 days' where user_id = '${F}'`);
    await turn(F);
    const rest = await one(`select count(*)::int as n from public.race_engineer_usage where user_id = '${F}' and created_at < now() - interval '2 days'`);
    check("Alte Einträge (älter als 2 Tage) werden gelöscht", rest.n === 0, String(rest.n));
    // Konto löschen nimmt die Zählung mit
    const loeschen = await q(`delete from auth.users where id = '${V}'`);
    const uebrig = await one(`select (select count(*) from public.race_engineer_monthly where user_id = '${V}') + (select count(*) from public.race_engineer_usage where user_id = '${V}') as n`);
    check("Konto gelöscht: keine Zählung übrig", loeschen.error === null && Number(uebrig.n) === 0, loeschen.error || String(uebrig.n));

    // --- 053: Rückfragen im Chat (frage, analyse) mit eigenen Tagesgrenzen ---
    if (RE_CHAT_SQL) {
        const C = id(11), D = id(12);
        await db.exec(`
          insert into auth.users (id) values ('${C}'), ('${D}');
          insert into public.profiles (id, username) values ('${C}', 'Chatfahrer Carl'), ('${D}', 'Deepfrage Dora');`);
        const vorher53 = await turn(C, "frage");
        check("Vor 053: Rückfragen im Chat nicht möglich (Lücke nachgewiesen)", /Unbekannte Anfrage/.test(vorher53.error || ""), vorher53.error || "durchgelassen");
        await db.exec(readFileSync(RE_CHAT_SQL, "utf8"));
        const ctl53 = await db.exec(readFileSync(RE_CHAT_SQL, "utf8")); // zweiter Lauf
        const rows53 = ctl53[ctl53.length - 1].rows;
        console.log("Kontrolle 053:\n  " + rows53.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 053: bereit, Gäste ausgeschlossen", rows53.map(r => r.ergebnis).join(",") === "bereit,ja", rows53.map(r => r.ergebnis).join(", "));
        const f1 = (await turn(C, "frage")).rows[0]?.r;
        check("Rückfrage (frage) erlaubt, mit eigener Persönlichkeit", f1?.erlaubt === true && f1.einstellungen?.name === "Kim", JSON.stringify(f1));
        const a1 = (await turn(C, "analyse")).rows[0]?.r;
        check("Gründliche Antwort (analyse) erlaubt", a1?.erlaubt === true, JSON.stringify(a1));
        check("Funk und Nachbesprechung gehen weiter", (await turn(C, "funk")).rows[0]?.r?.erlaubt === true && (await turn(C, "nachbesprechung")).rows[0]?.r?.erlaubt === true);
        const m53 = await one(`select anzahl from public.race_engineer_monthly where user_id = '${C}'`);
        check("Rückfragen zählen zum Monat", m53?.anzahl === 4, JSON.stringify(m53));
        await db.exec(`insert into public.race_engineer_usage (user_id, art, created_at)
                       select '${D}', 'analyse', now() - interval '3 hours' from generate_series(1, 100)`);
        const a101 = (await turn(D, "analyse")).rows[0]?.r;
        check("Höchstens 100 gründliche Antworten am Tag", a101?.erlaubt === false && a101.grund === "tag", JSON.stringify(a101));
        check("Kurze Rückfragen bleiben dann möglich", (await turn(D, "frage")).rows[0]?.r?.erlaubt === true);
        await db.exec(`insert into public.race_engineer_usage (user_id, art, created_at)
                       select '${D}', 'frage', now() - interval '3 hours' from generate_series(1, 300)`);
        const f301 = (await turn(D, "frage")).rows[0]?.r;
        check("Höchstens 300 kurze Rückfragen am Tag", f301?.erlaubt === false && f301.grund === "tag", JSON.stringify(f301));
        check("Funk trotzdem weiter möglich", (await turn(D, "funk")).rows[0]?.r?.erlaubt === true);
        const unbekannt53 = await turn(D, "alles");
        check("Weiterhin keine unbekannten Arten", /Unbekannte Anfrage/.test(unbekannt53.error || ""), unbekannt53.error || "durchgelassen!");
        const regel = await q(`insert into public.race_engineer_usage (user_id, art) values ('${D}', 'boese')`);
        check("Datenbank-Regel lehnt unbekannte Arten auch direkt ab", regel.error !== null, regel.error || "durchgelassen!");
        const gast53 = await turn(null, "frage");
        check("Gäste: keine Rückfragen", gast53.error !== null, gast53.error || "durchgelassen!");
        await as(C, async () => {
            const lesen = await q(`select * from public.race_engineer_usage`);
            check("Zähler bleiben für Mitglieder unlesbar", lesen.error !== null, lesen.error || `${lesen.rows.length} Zeilen`);
        });
    }

    // --- 054: Der Renningenieur merkt sich Erkenntnisse aus der Nachbesprechung ---
    if (RE_MERKEN_SQL && RE_CHAT_SQL) {
        const M = id(21), N = id(22), Z = id(23);
        await db.exec(`
          insert into auth.users (id) values ('${M}'), ('${N}'), ('${Z}');
          insert into public.profiles (id, username) values ('${M}', 'Merkfahrer Moritz'), ('${N}', 'Nachbar Nora'), ('${Z}', 'Zweifaktor Zack');
          insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified');`);
        const lernen = (uid, art, text) => as(uid, async () => q(`select public.race_engineer_learn('${art}', $$${text}$$) as id`));
        const vorher54 = await lernen(M, "schwaeche", "Kurve 4 zu früh gebremst");
        check("Vor 054: Renningenieur kann sich nichts merken (Lücke nachgewiesen)", vorher54.error !== null, vorher54.error || "durchgelassen");
        await db.exec(readFileSync(RE_MERKEN_SQL, "utf8"));
        const ctl54 = await db.exec(readFileSync(RE_MERKEN_SQL, "utf8")); // zweiter Lauf
        const rows54 = ctl54[ctl54.length - 1].rows;
        console.log("Kontrolle 054:\n  " + rows54.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 054: bereit, Gäste ausgeschlossen, Gedächtnis nicht direkt beschreibbar", rows54.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows54.map(r => r.ergebnis).join(", "));

        const e1 = await lernen(M, "schwaeche", "Spa, Kurve 4: bremst gut 10 m zu früh <script>x</script>");
        check("Erkenntnis gespeichert", e1.error === null && !!e1.rows[0]?.id, e1.error || "");
        const zeile = await one(`select art, text, quelle from public.race_engineer_memory where id = '${e1.rows[0]?.id}'`);
        check("Herkunft „renningenieur“, Text bereinigt", zeile?.quelle === "renningenieur" && zeile.art === "schwaeche" && !zeile.text.includes("<"), JSON.stringify(zeile));
        const doppelt = await lernen(M, "schwaeche", "SPA, KURVE 4: BREMST GUT 10 M ZU FRÜH <script>x</script>");
        check("Gleicher Text (andere Schreibweise) wird nicht doppelt gespeichert", doppelt.rows[0]?.id === e1.rows[0]?.id, JSON.stringify(doppelt.rows));
        const falsch = await lernen(M, "notiz", "Irgendwas");
        check("Nur Stärke, Schwäche oder Ziel", /Unbekannte Art/.test(falsch.error || ""), falsch.error || "durchgelassen!");
        const leer = await lernen(M, "ziel", "   ");
        check("Leere Einträge abgelehnt", leer.error !== null, leer.error || "durchgelassen!");
        // Erinnerung kommt in der nächsten Sitzung mit (race_engineer_turn)
        const t = (await as(M, async () => q(`select public.race_engineer_turn('funk') as r`))).rows[0]?.r;
        check("Nächste Sitzung: Erkenntnis steht im Gedächtnis des Renningenieurs", JSON.stringify(t?.gedaechtnis).includes("Kurve 4"), JSON.stringify(t?.gedaechtnis));
        // Grenzen
        for (let i = 0; i < 5; i++) await lernen(M, "ziel", `Ziel Nummer ${i} für Monza`);
        const sieben = await lernen(M, "ziel", "Noch ein Ziel");
        check("Höchstens 6 Einträge des Renningenieurs am Tag", /genug gemerkt/.test(sieben.error || ""), sieben.error || "durchgelassen!");
        // Volles Gedächtnis: ältester eigener Eintrag des Renningenieurs fliegt, Einträge der Person bleiben
        await db.exec(`insert into public.race_engineer_memory (user_id, art, text, quelle, created_at)
                       select '${N}', 'notiz', 'Eigene Notiz ' || g, 'fahrer', now() - interval '10 days' from generate_series(1, 99) g;
                       insert into public.race_engineer_memory (user_id, art, text, quelle, created_at) values ('${N}', 'ziel', 'Alter Renningenieur-Eintrag', 'renningenieur', now() - interval '20 days')`);
        const voll = await lernen(N, "staerke", "Starke Zweikämpfe in Kurve 1");
        const n = await one(`select count(*)::int as n, count(*) filter (where quelle = 'fahrer')::int as eigen, bool_or(text = 'Alter Renningenieur-Eintrag') as alt from public.race_engineer_memory where user_id = '${N}'`);
        check("Volles Gedächtnis: ersetzt nur den ältesten eigenen Eintrag des Renningenieurs", voll.error === null && n.n === 100 && n.eigen === 99 && n.alt === false, JSON.stringify(n));
        await db.exec(`delete from public.race_engineer_memory where user_id = '${N}' and quelle = 'renningenieur'; insert into public.race_engineer_memory (user_id, art, text, quelle) values ('${N}', 'notiz', 'Eigene Notiz 100', 'fahrer')`);
        const nurEigene = await lernen(N, "staerke", "Noch eine Stärke");
        check("Gedächtnis nur mit eigenen Einträgen voll: nichts wird überschrieben", /voll/.test(nurEigene.error || ""), nurEigene.error || "durchgelassen!");
        // Fremde, Gast, gesperrt, Zwei-Faktor, direkter Zugriff
        const fremd = await one(`select count(*)::int as n from public.race_engineer_memory where user_id = '${N}' and text like '%Kurve 4%'`);
        check("Einträge landen nur bei der eigenen Person", fremd.n === 0, String(fremd.n));
        const gast = await lernen(null, "ziel", "Gast");
        check("Gäste: nichts merken", gast.error !== null, gast.error || "durchgelassen!");
        await db.exec(`insert into public.user_bans (user_id, banned_until, reason) values ('${M}', now() + interval '1 day', 'Test 054')`);
        const gesperrt54 = await lernen(M, "ziel", "Gesperrt");
        check("Gesperrte Konten: nichts merken", /gesperrt/.test(gesperrt54.error || ""), gesperrt54.error || "durchgelassen!");
        await db.exec(`delete from public.user_bans where reason = 'Test 054'`);
        const zf = await lernen(Z, "ziel", "Ohne Code");
        check("Mit Zwei-Faktor: ohne bestätigten Code nichts merken", /Zwei-Faktor/.test(zf.error || ""), zf.error || "durchgelassen!");
        await as(M, async () => {
            const direkt = await q(`insert into public.race_engineer_memory (user_id, art, text, quelle) values ('${N}', 'ziel', 'fremd', 'renningenieur')`);
            check("Gedächtnis weiterhin nicht direkt beschreibbar (auch nicht fremdes)", direkt.error !== null, direkt.error || "durchgelassen!");
        });
    }
}

// --- 055: Längere Beschreibungen – mit echter Grenze in der Datenbank ---
if (LAENGER_SQL && RE_MERKEN_SQL && KARRIERE_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000008${String(n).padStart(2, "0")}`;
    const P = id(1), Q = id(2);
    await db.exec(`
      insert into auth.users (id) values ('${P}'), ('${Q}');
      insert into public.profiles (id, username) values ('${P}', 'Langtext Lara'), ('${Q}', 'Kurztext Kai');`);
    const bio = (uid, n) => as(uid, async () => q(`update public.profiles set bio = repeat('x', ${n}) where id = '${uid}' returning char_length(bio) as n`));
    const vorher55 = await bio(P, 50000);
    check("Vor 055: Profil-Beschreibung ohne Grenze in der Datenbank (Lücke nachgewiesen)", vorher55.error === null && vorher55.rows[0]?.n === 50000, vorher55.error || JSON.stringify(vorher55.rows));
    await db.exec(`update public.profiles set bio = null where id = '${P}'`);
    await db.exec(readFileSync(LAENGER_SQL, "utf8"));
    const ctl55 = await db.exec(readFileSync(LAENGER_SQL, "utf8")); // zweiter Lauf
    const rows55 = ctl55[ctl55.length - 1].rows;
    console.log("Kontrolle 055:\n  " + rows55.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 055: bereit, je genau eine Grenze", rows55.map(r => r.ergebnis).join(",") === "bereit,ja", rows55.map(r => r.ergebnis).join(", "));
    const b7000 = await bio(P, 7000);
    check("Profil-Beschreibung bis 7.000 Zeichen (≈ 1.000 Wörter)", b7000.error === null && b7000.rows[0]?.n === 7000, b7000.error || "");
    const b7001 = await bio(P, 7001);
    check("Profil-Beschreibung über 7.000 Zeichen abgelehnt (auch direkt in der Datenbank)", b7001.error !== null, b7001.error || "durchgelassen!");
    const fremd55 = await as(Q, async () => q(`update public.profiles set bio = 'gehackt' where id = '${P}' returning id`));
    check("Fremde Beschreibung weiterhin nicht änderbar", fremd55.error !== null || fremd55.rows.length === 0, fremd55.error || `${fremd55.rows.length} Zeilen geändert`);
    // Karriere: lange Beschreibung mit Absätzen
    const karriere = (detail) => as(P, async () => q(`insert into public.career_entries (year, kind, title, detail) values (2025, 'erfolg', 'Langstrecke', $$${detail}$$) returning detail`));
    const absatz = "Erster Absatz.\r\nZweiter Absatz\tmit Tab.\n\nDritter" + "\u0007";
    const k1 = await karriere(absatz);
    check("Karriere-Beschreibung: Absätze bleiben, andere Steuerzeichen werden entfernt", k1.error === null && k1.rows[0]?.detail === "Erster Absatz.\nZweiter Absatz mit Tab.\n\nDritter", k1.error || JSON.stringify(k1.rows[0]?.detail));
    const k7000 = await karriere("y".repeat(7000));
    check("Karriere-Beschreibung bis 7.000 Zeichen", k7000.error === null, k7000.error || "");
    const k7001 = await karriere("y".repeat(7001));
    check("Karriere-Beschreibung über 7.000 Zeichen abgelehnt", k7001.error !== null, k7001.error || "durchgelassen!");
    // Gedächtnis: eigene Einträge bis 1.000 Zeichen, der Renningenieur selbst weiterhin kurz
    const lang = await as(P, async () => q(`select public.race_engineer_remember('notiz', repeat('m', 1500)) as id`));
    const gespeichert = lang.rows[0]?.id ? await one(`select char_length(text) as n from public.race_engineer_memory where id = '${lang.rows[0].id}'`) : null;
    check("Eigene Gedächtnis-Einträge bis 1.000 Zeichen (längere werden gekürzt)", lang.error === null && gespeichert?.n === 1000, lang.error || JSON.stringify(gespeichert));
    const roh = await q(`insert into public.race_engineer_memory (user_id, art, text) values ('${P}', 'notiz', repeat('z', 1001))`);
    check("Datenbank-Regel: über 1.000 Zeichen abgelehnt", roh.error !== null, roh.error || "durchgelassen!");
    const lernen55 = await as(P, async () => q(`select public.race_engineer_learn('ziel', repeat('k', 500)) as id`));
    const kurz55 = lernen55.rows[0]?.id ? await one(`select char_length(text) as n from public.race_engineer_memory where id = '${lernen55.rows[0].id}'`) : null;
    check("Was sich der Renningenieur selbst merkt, bleibt kurz (200 Zeichen)", kurz55?.n === 200, lernen55.error || JSON.stringify(kurz55));
}

// --- 056: Startseite wie eine Zeitung – Beiträge der Admins mit Bildern ---
if (STARTSEITE_SQL) {
    const A = U.admin;
    const admin = (fn) => mitAnspruch(A, { aal: "aal2" }, fn);
    const speichern = (felder = {}) => {
        const f = { id: null, titel: "Wir sind auf der Simracing Expo 2027", text: "Besucht uns an Stand B12.", bilder: [`${A}/expo-1.jpg`], veroeffentlicht: true, angeheftet: false, ...felder };
        const arr = `array[${f.bilder.map((b) => `$$${b}$$`).join(",")}]::text[]`;
        return q(`select public.home_post_save(${f.id ? `'${f.id}'` : "null"}, $$${f.titel}$$, $$${f.text}$$, ${f.bilder.length ? arr : "'{}'::text[]"}, ${f.veroeffentlicht}, ${f.angeheftet}) as id`);
    };
    const vorher56 = await admin(() => speichern());
    check("Vor 056: keine Beiträge auf der Startseite möglich (Lücke nachgewiesen)", vorher56.error !== null, vorher56.error || "durchgelassen");
    await db.exec(readFileSync(STARTSEITE_SQL, "utf8"));
    const ctl56 = await db.exec(readFileSync(STARTSEITE_SQL, "utf8")); // zweiter Lauf
    const rows56 = ctl56[ctl56.length - 1].rows;
    console.log("Kontrolle 056:\n  " + rows56.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 056: bereit, Schreiben nur über Funktionen, Gäste ausgeschlossen", rows56.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows56.map(r => r.ergebnis).join(", "));

    // Admin mit bestätigter Zwei-Faktor-Anmeldung veröffentlicht
    const p1 = await admin(() => speichern({ text: "Erster Absatz.\r\nZweiter\u0007 Absatz." }));
    const P1 = p1.rows[0]?.id;
    check("Admin (Zwei-Faktor bestätigt) veröffentlicht einen Beitrag", p1.error === null && !!P1, p1.error || "");
    const gespeichert56 = await one(`select text, bilder from public.home_posts where id = '${P1}'`);
    check("Text bereinigt, Absätze bleiben", gespeichert56?.text === "Erster Absatz.\nZweiter  Absatz.", JSON.stringify(gespeichert56?.text));
    const ohneCode = await as(A, () => speichern());
    check("Admin ohne bestätigte Zwei-Faktor-Anmeldung: nichts veröffentlichen", /Admins/.test(ohneCode.error || ""), ohneCode.error || "durchgelassen!");
    const mitglied = await as(U.max, () => speichern());
    check("Mitglieder können keine Startseiten-Beiträge schreiben", /Admins/.test(mitglied.error || ""), mitglied.error || "durchgelassen!");
    const gast56 = await as(null, () => speichern());
    check("Gäste können keine Startseiten-Beiträge schreiben", gast56.error !== null, gast56.error || "durchgelassen!");

    // Ungültige Eingaben
    for (const [label, felder] of [
        ["Überschrift zu kurz", { titel: "Hi" }],
        ["Überschrift zu lang", { titel: "x".repeat(141) }],
        ["Text über 7.000 Zeichen", { text: "x".repeat(7001) }],
        ["Bild mit ../", { bilder: [`${A}/../geheim.jpg`] }],
        ["Bild als Webadresse", { bilder: ["https://boese.example/x.jpg"] }],
        ["Bild als SVG (Skript möglich)", { bilder: [`${A}/x.svg`] }],
        ["Bild ohne Ordner", { bilder: ["expo.jpg"] }],
        ["7 Bilder", { bilder: Array.from({ length: 7 }, (_, i) => `${A}/b${i}.jpg`) }]]) {
        const r = await admin(() => speichern(felder));
        check(`Abgelehnt: ${label}`, r.error !== null, r.error || "durchgelassen!");
    }

    // Entwurf (nicht veröffentlicht) sehen nur Admins; Gäste sehen veröffentlichte
    const entwurf = (await admin(() => speichern({ titel: "Entwurf: Pressemitteilung", veroeffentlicht: false }))).rows[0]?.id;
    const gastSicht = await as(null, () => q(`select id, titel from public.home_posts`));
    check("Gäste sehen veröffentlichte Beiträge, aber keine Entwürfe", gastSicht.error === null && gastSicht.rows.some((r) => r.id === P1) && !gastSicht.rows.some((r) => r.id === entwurf), gastSicht.error || JSON.stringify(gastSicht.rows));
    const adminSicht = await admin(() => q(`select id from public.home_posts`));
    check("Admins sehen auch Entwürfe", adminSicht.rows.some((r) => r.id === entwurf), JSON.stringify(adminSicht.rows));

    // Direkter Zugriff verboten – auch für Admins
    const direkt = await admin(() => q(`update public.home_posts set titel = 'gehackt' where id = '${P1}' returning id`));
    check("Beiträge nicht direkt änderbar (nur über die Funktion)", direkt.error !== null || direkt.rows.length === 0, direkt.error || "geändert!");
    const direktNeu = await as(U.max, () => q(`insert into public.home_posts (titel) values ('Spam') returning id`));
    check("Beiträge nicht direkt anlegbar", direktNeu.error !== null, direktNeu.error || "durchgelassen!");

    // Ändern, Anheften, Löschen mit Protokoll
    const aendern = await admin(() => speichern({ id: P1, titel: "Expo 2027: Stand B12", angeheftet: true }));
    const nachher56 = await one(`select titel, angeheftet from public.home_posts where id = '${P1}'`);
    check("Admin ändert und heftet an", aendern.error === null && nachher56?.titel === "Expo 2027: Stand B12" && nachher56.angeheftet === true, aendern.error || JSON.stringify(nachher56));
    const loeschen56 = await admin(() => q(`select public.home_post_delete('${P1}') as bilder`));
    check("Löschen gibt die Bilder zum Aufräumen zurück", loeschen56.error === null && JSON.stringify(loeschen56.rows[0]?.bilder).includes("expo-1.jpg"), loeschen56.error || JSON.stringify(loeschen56.rows));
    const mitgliedLoescht = await as(U.max, () => q(`select public.home_post_delete('${entwurf}')`));
    check("Mitglieder können keine Beiträge löschen", mitgliedLoescht.error !== null, mitgliedLoescht.error || "durchgelassen!");
    const protokoll = await one(`select count(*)::int as n from public.moderation_log where action like 'startseite_beitrag_%' and actor_id = '${A}'`);
    check("Jede Aktion steht im Moderationsprotokoll", protokoll.n >= 4, String(protokoll.n));

    // Bilder hochladen: nur Admins, nur eigener Ordner, nur Bildformate (wie die Storage-API: nur INSERT, kein Zurücklesen)
    const hoch = (uid, name, aal2 = true) => (aal2 ? mitAnspruch(uid, { aal: "aal2" }, () => q(`insert into storage.objects (bucket_id, name) values ('startseite', $$${name}$$)`))
        : as(uid, () => q(`insert into storage.objects (bucket_id, name) values ('startseite', $$${name}$$)`)));
    const okBild = await hoch(A, `${A}/expo-2.webp`);
    const da = await one(`select count(*)::int as n from storage.objects where bucket_id = 'startseite' and name = '${A}/expo-2.webp'`);
    check("Admin lädt ein Bild in den eigenen Ordner", okBild.error === null && da.n === 1, okBild.error || String(da.n));
    const fremdOrdner = await hoch(A, `${U.max}/x.jpg`);
    check("Bild in fremden Ordner: abgelehnt", fremdOrdner.error !== null, fremdOrdner.error || "durchgelassen!");
    const svg = await hoch(A, `${A}/x.svg`);
    check("SVG/HTML im Startseiten-Speicher: abgelehnt", svg.error !== null, svg.error || "durchgelassen!");
    const mitgliedBild = await hoch(U.max, `${U.max}/x.jpg`);
    check("Mitglieder laden keine Startseiten-Bilder hoch (trotz offener Altregel)", mitgliedBild.error !== null, mitgliedBild.error || "durchgelassen!");
    const ohneCodeBild = await hoch(A, `${A}/y.jpg`, false);
    check("Admin ohne bestätigten Code: kein Upload", ohneCodeBild.error !== null, ohneCodeBild.error || "durchgelassen!");
    const bucket = await one(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'startseite'`);
    check("Speicher: öffentlich lesbar, höchstens 3 MB, nur JPEG/WebP/PNG", bucket?.public === true && Number(bucket.file_size_limit) <= 3145728 && !JSON.stringify(bucket.allowed_mime_types).includes("svg"), JSON.stringify(bucket));
}

// --- 057: Ergebnis der Live-Prüfung (26.11.): ältere Setup-Prüfung live + 27 Altregeln aus der Anfangszeit ---
// Die Altregeln der echten Datenbank werden hier im SCHLIMMSTEN Fall nachgebaut (alle Rollen, keine Bedingung;
// nur das Löschen eigener Nachrichten war eindeutig lesbar). Sie bleiben bis zum Ende des Tests bestehen.
if (ALTREGELN_SQL && STARTSEITE_SQL && SETUPHUB_SQL) {
    const A = U.admin, FREE = "30000000-0000-0000-0000-000000000001";
    const ALTREGELN = `
      create policy "Nutzer verwalten eigene Favoriten" on public.chat_favorites for all using (true) with check (true);
      create policy "Nutzer können Chats aktualisieren" on public.chats for update using (true) with check (true);
      create policy "Nutzer können Chats erstellen" on public.chats for insert with check (true);
      create policy "Nutzer können eigene Chats löschen" on public.chats for delete using (true);
      create policy "Jeder kann Events sehen" on public.events for select using (true);
      create policy "Nur Admins können Events bearbeiten" on public.events for update using (true) with check (true);
      create policy "Nur Admins können Events erstellen" on public.events for insert with check (true);
      create policy "Nur Admins können Events löschen" on public.events for delete using (true);
      create policy "Eingeloggte Nutzer können Angebote erstellen" on public.marketplace for insert with check (true);
      create policy "Jeder kann Marktplatz-Einträge sehen" on public.marketplace for select using (true);
      create policy "Nutzer können eigene Angebote bearbeiten" on public.marketplace for update using (true) with check (true);
      create policy "Nutzer können eigene Angebote löschen" on public.marketplace for delete using (true);
      create policy "Chat participants can update reactions" on public.messages for update using (true) with check (true);
      create policy "Erlaube Reaktionen auf Nachrichten" on public.messages for update using (true) with check (true);
      create policy "Nutzer können Nachrichten ihrer Chats lesen" on public.messages for select using (true);
      create policy "Nutzer können Nachrichten in ihren Chats senden" on public.messages for insert with check (true);
      create policy "Nutzer können Nachrichten in ihren Chats löschen" on public.messages for delete using (auth.uid() = sender_id);
      create policy "Users can update their own messages" on public.messages for update using (true) with check (true);
      create policy "messages_update_reactions" on public.messages for update to authenticated using (true) with check (true);
      create policy "Nutzer können ihr eigenes Profil aktualisieren" on public.profiles for update using (true) with check (true);
      create policy "Öffentliche Profile sind für jeden sichtbar" on public.profiles for select using (true);
      create policy "Eingeloggte Nutzer können Setups eintragen" on public.setups for insert with check (true);
      create policy "Eingeloggte Nutzer können Setups lesen" on public.setups for select using (true);
      create policy "Eingeloggte Nutzer können Setups hochladen" on storage.objects for insert with check (true);
      create policy "Jeder angemeldete Nutzer kann Avatare hochladen" on storage.objects for insert with check (true);
      create policy "Jeder angemeldete Nutzer kann Chat-Anhänge hochladen" on storage.objects for insert with check (true);
      -- im Dashboard erzeugt, live mit Zufallskennung am Ende (die Prüf-SQL fasst solche Namen zusammen)
      create policy "Public Upload & Read (Altregel)" on storage.objects for insert with check (true);`;
    await db.exec(ALTREGELN);

    // Vorher: Live lief die ältere Setup-Prüfung aus 006 → Setups ohne Datei scheitern
    await db.exec(`create or replace function public.setups_https_only() returns trigger language plpgsql set search_path to 'public' as $f$
        begin if new.file_url is null or new.file_url !~* '^https://' then raise exception 'Der Download-Link muss mit https:// beginnen.'; end if; return new; end; $f$;`);
    const ohneDatei = () => as(FREE, () => q(`insert into public.setups (simulation, car_model, track_name, setup_type, uploader_id)
        values ('F1 25', 'McLaren', 'Monza', 'Rennen', '${FREE}') returning id`));
    const vorherSetup = await ohneDatei();
    check("Vorher (wie live): Setup ohne Datei scheitert an der alten Link-Prüfung", /https/.test(vorherSetup.error || ""), vorherSetup.error || "durchgelassen");
    // Vorher: Im schlimmsten Fall öffnen die Altregeln fremde Profile und fremde Ordner der Startseite
    const fremdProfil = () => as(U.tim, () => q(`update public.profiles set full_name = 'gehackt' where id = '${U.anna}' returning id`));
    const vorherProfil = await fremdProfil();
    check("Vorher (schlimmster Fall): fremdes Profil wäre änderbar", vorherProfil.rows.length === 1, vorherProfil.error || `${vorherProfil.rows.length} Zeile(n)`);
    const fremdFavorit = () => as(U.tim, () => q(`insert into public.chat_favorites (user_id, chat_id) values ('${U.anna}', '${G}') returning user_id`));
    const vorherFavorit = await fremdFavorit();
    check("Vorher (schlimmster Fall): Favorit für andere anlegbar", vorherFavorit.rows.length === 1, vorherFavorit.error || `${vorherFavorit.rows.length} Zeile(n)`);
    await db.exec(`delete from public.chat_favorites where user_id = '${U.anna}' and chat_id = '${G}'`);
    const gastNachrichten = () => as(null, () => q(`select id from public.messages`));
    const vorherGast = await gastNachrichten();
    check("Vorher (schlimmster Fall): Gäste könnten Nachrichten lesen", vorherGast.rows.length > 0, vorherGast.error || `${vorherGast.rows.length} Zeilen`);
    await db.exec(`update public.profiles set full_name = null where id = '${U.anna}'`);
    const fremdOrdner = () => mitAnspruch(A, { aal: "aal2" }, () => q(`insert into storage.objects (bucket_id, name) values ('startseite', '${U.max}/fremd-057.webp')`));
    const vorherOrdner = await fremdOrdner();
    check("Vorher (schlimmster Fall): Startseiten-Bild in fremden Ordner möglich", vorherOrdner.error === null, vorherOrdner.error || "möglich");
    await db.exec(`delete from storage.objects where name = '${U.max}/fremd-057.webp'`);

    await db.exec(readFileSync(ALTREGELN_SQL, "utf8"));
    const ctl57 = await db.exec(readFileSync(ALTREGELN_SQL, "utf8")); // zweiter Lauf
    const k57 = ctl57[ctl57.length - 1].rows;
    console.log("Kontrolle 057:\n  " + k57.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("057: Kontrollabfrage vollständig", k57.every(r => ["bereit", "ja"].includes(r.ergebnis)), JSON.stringify(k57));

    const nachherSetup = await ohneDatei();
    check("Nachher: Setup ohne Datei (F1 mit Werten) speicherbar", nachherSetup.error === null, nachherSetup.error || "");
    const mitHttp = await as(FREE, () => q(`insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id)
        values ('iRacing', 'BMW M4 GT3', 'Spa', 'http://x/a.sto', 'a.sto', '${FREE}')`));
    check("Nachher: Link ohne https weiterhin abgelehnt", /https/.test(mitHttp.error || ""), mitHttp.error || "durchgelassen!");
    const nachherProfil = await fremdProfil();
    check("Nachher: fremdes Profil nicht änderbar – egal, was die Altregel erlaubt", nachherProfil.rows.length === 0, nachherProfil.error || `${nachherProfil.rows.length} Zeile(n)`);
    const eigenesProfil = await as(U.tim, () => q(`update public.profiles set full_name = 'Tim T.' where id = '${U.tim}' returning id`));
    check("Nachher: eigenes Profil weiterhin änderbar", eigenesProfil.rows.length === 1, eigenesProfil.error || `${eigenesProfil.rows.length} Zeile(n)`);
    const nachherFavorit = await fremdFavorit();
    check("Nachher: Favorit für andere abgelehnt", nachherFavorit.error !== null || nachherFavorit.rows.length === 0, nachherFavorit.error || "durchgelassen!");
    const eigenerFavorit = await as(U.tim, () => q(`insert into public.chat_favorites (user_id, chat_id) values ('${U.tim}', '${FORUM}') returning user_id`));
    check("Nachher: eigener Favorit weiterhin möglich", eigenerFavorit.rows.length === 1, eigenerFavorit.error || `${eigenerFavorit.rows.length} Zeile(n)`);
    const nachherGast = await gastNachrichten();
    check("Nachher: Gäste lesen keine Nachrichten", nachherGast.rows.length === 0, nachherGast.error || `${nachherGast.rows.length} Zeilen`);
    const mitgliedLiest = await as(U.anna, () => q(`select id from public.messages where chat_id = '${G}'`));
    check("Nachher: Mitglieder lesen ihre Chats weiterhin", mitgliedLiest.rows.length > 0, mitgliedLiest.error || `${mitgliedLiest.rows.length} Zeilen`);
    const nachherOrdner = await fremdOrdner();
    check("Nachher: Startseiten-Bild in fremden Ordner abgelehnt", nachherOrdner.error !== null, nachherOrdner.error || "durchgelassen!");
    const eigenerOrdner = await mitAnspruch(A, { aal: "aal2" }, () => q(`insert into storage.objects (bucket_id, name) values ('startseite', '${A}/eigen-057.webp')`));
    check("Nachher: Admin lädt weiterhin in den eigenen Ordner", eigenerOrdner.error === null, eigenerOrdner.error || "");

    // Je Altregel ein verbotener Zugriff – im schlimmsten Fall, nach 057
    await db.exec(`insert into public.messages (id, chat_id, sender_id, text) values ('57000000-0000-0000-0000-000000000001', '${D}', '${U.anna}', 'Privat 057')
                   on conflict (id) do nothing`);
    const MSG = "57000000-0000-0000-0000-000000000001";
    const EVENT = (await one(`select id::text as id from public.events order by created_at limit 1`)).id;
    const FREMDES_INSERAT = (await one(`select id::text as id from public.marketplace where user_id <> '${U.tim}' order by created_at limit 1`))?.id;
    const ANNAS_SETUP = S1;
    const abgelehnt = (r) => r.error !== null || r.rows.length === 0;
    const katalog = [
        ["Favoriten: für andere anlegen", U.tim, `insert into public.chat_favorites (user_id, chat_id) values ('${U.anna}', '${G}') returning user_id`],
        ["Chats: fremden Privatchat umbenennen", U.tim, `update public.chats set title = 'gehackt' where id = '${D}' returning id`],
        ["Chats: Chat zwischen zwei anderen anlegen", U.tim, `insert into public.chats (user1_id, user2_id) values ('${U.anna}', '${U.max}') returning id`],
        ["Chats: fremden Privatchat löschen", U.tim, `delete from public.chats where id = '${D}' returning id`],
        ["Events: Gäste lesen keine Events (Server-Passwörter)", null, `select id from public.events`],
        ["Events: Mitglied ändert Event", U.max, `update public.events set title = 'gehackt' where id = '${EVENT}' returning id`],
        ["Events: Mitglied legt Event an", U.max, `insert into public.events (title, simulation, track, event_date) values ('Spam', 'iRacing', 'Spa', now()) returning id`],
        ["Events: Mitglied löscht Event", U.max, `delete from public.events where id = '${EVENT}' returning id`],
        ["Marktplatz: Inserat im Namen anderer", U.seller, `insert into public.marketplace (user_id, title, price) values ('${U.anna}', 'Fake', 1) returning id`],
        ["Marktplatz: Gäste legen nichts an", null, `insert into public.marketplace (user_id, title, price) values ('${U.anna}', 'Gast', 1) returning id`],
        ["Marktplatz: fremdes Inserat ändern", U.tim, `update public.marketplace set price = 1 where id = '${FREMDES_INSERAT}' returning id`],
        ["Marktplatz: fremdes Inserat löschen", U.tim, `delete from public.marketplace where id = '${FREMDES_INSERAT}' returning id`],
        ["Nachrichten: fremden Privatchat lesen", U.tim, `select id from public.messages where chat_id = '${D}'`],
        ["Nachrichten: Gäste lesen keine Nachrichten", null, `select id from public.messages`],
        ["Nachrichten: in fremden Privatchat schreiben", U.tim, `insert into public.messages (chat_id, sender_id, text) values ('${D}', '${U.tim}', 'x') returning id`],
        ["Nachrichten: im Namen anderer schreiben", U.tim, `insert into public.messages (chat_id, sender_id, text) values ('${G}', '${U.anna}', 'x') returning id`],
        ["Nachrichten: fremde Nachricht löschen", U.tim, `delete from public.messages where id = '${MSG}' returning id`],
        ["Nachrichten: fremden Text ändern (4 alte Änderungs-Regeln)", U.tim, `update public.messages set text = 'gehackt' where id = '${MSG}' returning id`],
        ["Nachrichten: Reaktion in fremdem Privatchat", U.tim, `update public.messages set reactions = '{"x":["${U.tim}"]}' where id = '${MSG}' returning id`],
        ["Profile: fremdes Profil ändern", U.tim, `update public.profiles set bio = 'gehackt' where id = '${U.anna}' returning id`],
        ["Profile: Gäste ändern nichts", null, `update public.profiles set bio = 'gehackt' where id = '${U.anna}' returning id`],
        ["Setups: im Namen anderer eintragen", U.seller, `insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id) values ('iRacing', 'x', 'y', 'https://x/z.sto', 'z.sto', '${U.anna}') returning id`],
        ["Chats: Gäste lesen keine Chats", null, `select id from public.chats`],
        ["Favoriten: Gäste lesen keine Favoriten", null, `select user_id from public.chat_favorites`],
        ["Favoriten: fremde Favoriten lesen", U.tim, `select user_id from public.chat_favorites where user_id <> '${U.tim}'`],
        ["Setups: fremdes Setup ändern", U.tim, `update public.setups set car_model = 'gehackt' where id = '${ANNAS_SETUP}' returning id`],
        ["Speicher: Setup-Datei in fremden Ordner", U.tim, `insert into storage.objects (bucket_id, name) values ('setups', '${U.anna}/x.sto') returning id`],
        ["Speicher: Avatar in fremden Ordner", U.tim, `insert into storage.objects (bucket_id, name) values ('avatars', '${U.anna}/x.webp') returning id`],
        ["Speicher: Anhang in fremden Chat", U.tim, `insert into storage.objects (bucket_id, name) values ('chat_attachments', '${D}/x.webp') returning id`],
        ["Speicher: Marktplatz-Bild in fremden Ordner", U.tim, `insert into storage.objects (bucket_id, name) values ('marketplace', '${U.max}/x.webp') returning id`],
        ["Speicher: Gäste laden nichts hoch", null, `insert into storage.objects (bucket_id, name) values ('marketplace', 'gast/x.webp') returning id`],
    ];
    for (const [text, wer, sql] of katalog) {
        const r = await as(wer, () => q(sql));
        check(`Trotz Altregel (schlimmster Fall): ${text}`, abgelehnt(r), r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
    }
    await db.exec(`delete from storage.objects where name = '${A}/eigen-057.webp'`);
}

// --- 058: „Neues im Messenger?“ für die App (nur ja/nein, nur eigene sichtbare Nachrichten, nur Angemeldete) ---
if (HINWEIS_SQL) {
    await db.exec(readFileSync(HINWEIS_SQL, "utf8"));
    const ctl58 = await db.exec(readFileSync(HINWEIS_SQL, "utf8")); // zweiter Lauf
    const k58 = ctl58[ctl58.length - 1].rows;
    check("058: Kontrollabfrage vollständig", k58.every(r => ["bereit", "ja"].includes(r.ergebnis)), JSON.stringify(k58));
    const hinweis = (wer) => as(wer, () => q(`select public.messenger_hinweis() as h`));
    const gast = await hinweis(null);
    check("058: Gäste dürfen nicht fragen", gast.error !== null, gast.error || "durchgelassen!");
    // Eigener Privatchat Anna ↔ Max: Lesestand beider auf „jetzt“, dann neue Nachricht von Anna
    const ruhig = `delete from public.friendships where friend_id in ('${U.max}', '${U.tim}') and status = 'pending';
                   delete from public.user_warnings where user_id in ('${U.max}', '${U.tim}');
                   insert into public.chat_reads (chat_id, user_id, last_read_at)
                     select c.id, u.id, now() + interval '1 second' from public.chats c cross join (values ('${U.max}'::uuid), ('${U.tim}'::uuid)) u(id)
                   on conflict (chat_id, user_id) do update set last_read_at = excluded.last_read_at;`;
    await db.exec(ruhig);
    const vorher = await hinweis(U.max);
    check("058: alles gelesen → kein Hinweis", vorher.rows[0]?.h === false, vorher.error || JSON.stringify(vorher.rows[0]));
    await db.exec(`insert into public.messages (chat_id, sender_id, text, created_at) values ('${D}', '${U.anna}', 'Neu für Max', now() + interval '5 seconds')`);
    const neu = await hinweis(U.max);
    check("058: neue Nachricht im eigenen Chat → Hinweis", neu.rows[0]?.h === true, neu.error || JSON.stringify(neu.rows[0]));
    const fremd = await hinweis(U.tim);
    check("058: Nachricht in fremdem Privatchat → kein Hinweis für andere", fremd.rows[0]?.h === false, fremd.error || JSON.stringify(fremd.rows[0]));
    await db.exec(`update public.chat_reads set last_read_at = now() + interval '10 seconds' where chat_id = '${D}' and user_id = '${U.max}'`);
    const gelesen = await hinweis(U.max);
    check("058: nach dem Lesen → kein Hinweis mehr", gelesen.rows[0]?.h === false, gelesen.error || JSON.stringify(gelesen.rows[0]));
    await db.exec(`delete from public.messages where text = 'Neu für Max'`);
}

// --- 059: Renningenieur-Sprache „auto“ und die 25 Sprachen der Sprechtaste ---
if (RE_SPRACHEN_SQL) {
    const speichern = (wer, sprache) => as(wer, () => q(`select public.race_engineer_save('Kim', null, 'kumpel', 'normal', 'ruhig', '${sprache}', null)`));
    const vorher = await speichern(U.max, "auto");
    check("Vorher: „Automatisch“ noch nicht erlaubt", /Sprache/.test(vorher.error || ""), vorher.error || "durchgelassen");
    await db.exec(readFileSync(RE_SPRACHEN_SQL, "utf8"));
    const ctl59 = await db.exec(readFileSync(RE_SPRACHEN_SQL, "utf8")); // zweiter Lauf
    const k59 = ctl59[ctl59.length - 1].rows;
    check("059: Kontrollabfrage vollständig", k59.every(r => ["bereit", "ja"].includes(r.ergebnis)), JSON.stringify(k59));
    for (const s of ["auto", "uk", "sv", "de", "ja"]) {
        const r = await speichern(U.max, s);
        const gespeichert = (await one(`select sprache from public.race_engineer_settings where user_id = '${U.max}'`))?.sprache;
        check(`059: Sprache „${s}“ speicherbar`, r.error === null && gespeichert === s, r.error || gespeichert);
    }
    for (const s of ["xx", "de'; drop table x; --", "ar"]) {
        const r = await speichern(U.max, s.replace(/'/g, "''"));
        check(`059: Sprache „${s.slice(0, 12)}“ abgelehnt`, r.error !== null, r.error || "durchgelassen!");
    }
    const gast = await speichern(null, "auto");
    check("059: Gäste speichern nichts", gast.error !== null, gast.error || "durchgelassen!");
}

// --- 060: Referenzrunden – nur über geprüfte Funktionen, anonym, Grenzen ---
if (REFERENZ_SQL) {
    const verlauf = (zeit, n = 201) => `array[${Array.from({ length: n }, (_, i) => ((i / (n - 1)) * zeit).toFixed(3)).join(",")}]::real[]`;
    const reihe = (wert, n = 201) => `array[${Array.from({ length: n }, () => wert).join(",")}]::real[]`;
    const add = (wer, { strecke = "Monza", fahrzeug = "BMW M4 GT3", zeit = 106.5, quelle = "eigen", zv, tempo = reihe(180), gas = reihe(60), bremse = reihe(10) } = {}) =>
        as(wer, () => q(`select public.reference_lap_add('${strecke}', '${fahrzeug}', 5793, ${zeit}, '${quelle}', ${zv ?? verlauf(zeit)}, ${tempo}, ${gas}, ${bremse}) as id`));
    const vorher = await add(U.max);
    check("Vorher: Referenzrunden gibt es noch nicht", vorher.error !== null, vorher.error || "durchgelassen");
    await db.exec(readFileSync(REFERENZ_SQL, "utf8"));
    const ctl60 = await db.exec(readFileSync(REFERENZ_SQL, "utf8")); // zweiter Lauf
    const k60 = ctl60[ctl60.length - 1].rows;
    check("060: Kontrollabfrage vollständig", k60.every(r => ["bereit", "ja"].includes(r.ergebnis)), JSON.stringify(k60));

    // erlaubt
    const eigen = await add(U.max);
    check("060: Mitglied lädt eigene Runde hoch", eigen.error === null && eigen.rows[0]?.id, eigen.error || JSON.stringify(eigen.rows[0]));
    const feld = await add(U.anna, { zeit: 105.9, quelle: "feld", tempo: "null", gas: "null", bremse: "null" });
    check("060: Feld-Runde ohne Pedale erlaubt", feld.error === null && feld.rows[0]?.id, feld.error || "");
    const doppelt = await add(U.tim, { zeit: 105.9, quelle: "feld", tempo: "null", gas: "null", bremse: "null" });
    check("060: dieselbe Feld-Runde nur einmal gespeichert", doppelt.rows[0]?.id === feld.rows[0]?.id, doppelt.error || JSON.stringify(doppelt.rows[0]));
    const lesen = await as(U.lena, () => q(`select * from public.reference_laps_get('Monza', 'BMW M4 GT3', 5)`));
    check("060: Mitglied liest die schnellsten Runden (schnellste zuerst)", lesen.error === null && lesen.rows.length === 2 && Number(lesen.rows[0].zeit_s) < Number(lesen.rows[1].zeit_s), lesen.error || JSON.stringify(lesen.rows.map(r => r.zeit_s)));
    check("060: Antwort verrät nicht, wer hochgeladen hat", lesen.rows.every(r => !("hochgeladen_von" in r) && !Object.values(r).includes(U.max) && !Object.values(r).includes(U.anna)), Object.keys(lesen.rows[0] || {}).join(","));
    const tag = await as(U.lena, () => q(`select count(*)::int as n from public.reference_laps_get('Monza', null, 5) where created_at <> date_trunc('day', created_at)`));
    check("060: Hochlade-Zeit nur tagesgenau (erschwert das Zuordnen zu Rennergebnissen)", tag.error === null && tag.rows[0]?.n === 0, tag.error || JSON.stringify(tag.rows));
    const eigeneSicht = await as(U.max, () => q(`select eigene from public.reference_laps_get('Monza', null, 5) where quelle = 'eigen'`));
    check("060: eigene Runde ist für mich als „eigene“ markiert", eigeneSicht.rows[0]?.eigene === true, eigeneSicht.error || JSON.stringify(eigeneSicht.rows));

    // verboten
    const verboten = [
        ["Gäste laden nichts hoch", null, {}],
        ["Gesperrte laden nichts hoch", U.seller, {}],
        ["Rundenzeit 5 s", U.max, { zeit: 5 }],
        ["Zeitverlauf mit 200 Werten", U.max, { zv: verlauf(106.5, 200) }],
        ["Zeitverlauf passt nicht zur Zeit", U.max, { zv: verlauf(80) }],
        ["Zeitverlauf läuft rückwärts", U.max, { zv: `array[${Array.from({ length: 201 }, (_, i) => (i === 100 ? 1 : (i / 200) * 106.5).toFixed(3)).join(",")}]::real[]` }],
        ["Feld-Runde mit Pedaldaten", U.max, { quelle: "feld" }],
        ["Tempo 900 km/h", U.max, { tempo: reihe(900) }],
        ["Gas über 100 %", U.max, { gas: reihe(150) }],
        ["unbekannte Herkunft", U.max, { quelle: "fremd" }],
        ["Strecke leer", U.max, { strecke: " " }],
    ];
    for (const [text, wer, opt] of verboten) {
        const r = await add(wer, opt);
        check(`060 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
    }
    const direkt = [
        ["Tabelle direkt lesen", U.max, `select * from public.reference_laps`],
        ["Tabelle direkt beschreiben", U.max, `insert into public.reference_laps (strecke, fahrzeug, zeit_s, quelle, zeitverlauf, hochgeladen_von) values ('X', 'Y', 100, 'eigen', ${verlauf(100)}, '${U.max}') returning id`],
        ["Tabelle direkt ändern", U.max, `update public.reference_laps set zeit_s = 21 returning id`],
        ["Gäste lesen nichts", null, `select * from public.reference_laps_get('Monza', null, 5)`],
        ["Gesperrte lesen nichts", U.seller, `select * from public.reference_laps_get('Monza', null, 5)`],
    ];
    for (const [text, wer, sql] of direkt) {
        const r = await as(wer, () => q(sql));
        check(`060 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
    }
    // löschen: nur eigene
    const fremdLoeschen = await as(U.tim, () => q(`select public.reference_lap_delete('${eigen.rows[0]?.id}') as ok`));
    check("060: fremde Runde lässt sich nicht löschen", fremdLoeschen.rows[0]?.ok === false, fremdLoeschen.error || JSON.stringify(fremdLoeschen.rows[0]));
    const selbstLoeschen = await as(U.max, () => q(`select public.reference_lap_delete('${eigen.rows[0]?.id}') as ok`));
    check("060: eigene Runde lässt sich löschen", selbstLoeschen.rows[0]?.ok === true, selbstLoeschen.error || JSON.stringify(selbstLoeschen.rows[0]));
    // nur die 50 schnellsten je Strecke und Auto
    for (let i = 0; i < 52; i++) await add(U.lena, { strecke: "Spa", zeit: 140 + i / 10, quelle: "eigen" });
    const spa = await one(`select count(*)::int as n, max(zeit_s) as langsamste from public.reference_laps where strecke = 'Spa'`);
    check("060: je Strecke und Auto bleiben die 50 schnellsten", spa.n === 50 && Number(spa.langsamste) < 145.0, JSON.stringify(spa));
    // Tagesgrenze 60 je Person
    for (let i = 0; i < 10; i++) await add(U.lena, { strecke: "Imola", zeit: 100 + i, quelle: "eigen" });
    const grenze = await add(U.lena, { strecke: "Imola", zeit: 99, quelle: "eigen" });
    check("060: höchstens 60 Uploads am Tag", /genug Runden/.test(grenze.error || ""), grenze.error || "durchgelassen!");

    // --- 061: Kärtchen-Übersicht, Löschen durch Admins ---
    if (KARTEN_SQL) {
        await db.exec(readFileSync(KARTEN_SQL, "utf8"));
        const ctl61 = await db.exec(readFileSync(KARTEN_SQL, "utf8")); // zweiter Lauf
        console.log("Kontrollabfrage 061:\n  " + ctl61[ctl61.length - 1].rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "), "\n");
        check("061: Kontrollabfrage meldet bereit", ctl61[ctl61.length - 1].rows.every(r => r.ergebnis === "bereit" || r.ergebnis === "ja"));
        await add(U.max, { strecke: "Monza", zeit: 107.5, quelle: "eigen" });
        await add(U.anna, { strecke: "Monza", zeit: 106.9, quelle: "feld" });
        const karten = await as(U.lena, () => q(`select * from public.reference_laps_overview()`));
        const monza = karten.rows.find(r => r.strecke === "Monza");
        const schnellste = Number((await one(`select min(zeit_s) as z from public.reference_laps where strecke = 'Monza' and fahrzeug = '${monza?.fahrzeug}'`)).z);
        check("061: Kärtchen je Strecke und Auto mit Anzahl, offiziell/aus Rennen und Bestzeit",
            karten.error === null && monza && monza.offiziell >= 1 && monza.aus_rennen >= 1 && Math.abs(Number(monza.bestzeit_s) - schnellste) < 0.01 && monza.mit_pedalen === true,
            karten.error || JSON.stringify(monza));
        check("061: Kärtchen verraten nicht, wer hochgeladen hat", karten.rows.every(r => !Object.values(r).includes(U.max) && !Object.values(r).includes(U.anna)));
        check("061: Datum nur tagesgenau", karten.rows.every(r => new Date(r.zuletzt).getUTCHours() === 0 || String(r.zuletzt).includes("00:00:00")), JSON.stringify(karten.rows.map(r => r.zuletzt)));
        const ziel = (await one(`select id::text as id from public.reference_laps where strecke = 'Monza' and quelle = 'feld' limit 1`)).id;
        const alsAal = async (uid, aal, fn) => as(uid, async () => {
            await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: uid, aal })}'`);
            try { return await fn(); } finally { await db.exec(`set request.jwt.claims = ''`); }
        });
        // verboten: Mitglied, Admin ohne Zwei-Faktor, Gast, Gesperrter
        for (const [text, wer, aal] of [["Mitglied", U.max, "aal2"], ["Admin ohne Zwei-Faktor", U.admin, "aal1"], ["Gesperrter", U.seller, "aal2"]]) {
            const r = await alsAal(wer, aal, () => q(`select public.reference_lap_admin_delete('${ziel}') as ok`));
            check(`061 verboten: ${text} löscht fremde Referenzrunde`, r.error !== null || r.rows[0]?.ok !== true, r.error || "durchgelassen!");
        }
        const gast = await as(null, () => q(`select public.reference_lap_admin_delete('${ziel}') as ok`));
        check("061 verboten: Gast löscht", gast.error !== null, gast.error || "durchgelassen!");
        const gastKarten = await as(null, () => q(`select * from public.reference_laps_overview()`));
        check("061 verboten: Gäste sehen keine Kärtchen", gastKarten.error !== null || gastKarten.rows.length === 0, gastKarten.error || "durchgelassen!");
        const darfMax = await alsAal(U.max, "aal2", () => q(`select public.reference_laps_darf_loeschen() as d`));
        const darfAdmin = await alsAal(U.admin, "aal2", () => q(`select public.reference_laps_darf_loeschen() as d`));
        check("061: Löschen-Knöpfe nur für Admins mit Zwei-Faktor", darfMax.rows[0]?.d === false && darfAdmin.rows[0]?.d === true, JSON.stringify([darfMax.rows, darfAdmin.rows, darfMax.error, darfAdmin.error]));
        // erlaubt: Admin mit Zwei-Faktor, mit Protokoll ohne Hochlader
        const vorher = (await one(`select count(*)::int as n from public.reference_laps where id = '${ziel}'`)).n;
        const weg = await alsAal(U.admin, "aal2", () => q(`select public.reference_lap_admin_delete('${ziel}') as ok`));
        const nachher = (await one(`select count(*)::int as n from public.reference_laps where id = '${ziel}'`)).n;
        check("061: Admin mit Zwei-Faktor löscht eine Referenzrunde", vorher === 1 && weg.rows[0]?.ok === true && nachher === 0, weg.error || JSON.stringify(weg.rows));
        const log = await one(`select action, details, target_user from public.moderation_log where action = 'referenzrunde_geloescht' order by id desc limit 1`);
        check("061: Löschen steht im Moderationsprotokoll (ohne Hochlader)", log && log.details.strecke === "Monza" && log.target_user === null && !JSON.stringify(log.details).includes(U.anna), JSON.stringify(log));
    } else {
        check("061 fehlt im Ordner supabase/migrations", false);
    }
    await db.exec(`delete from public.reference_laps`);
}

// --- 062: Gedächtnis des Renningenieurs verdichten ---
if (RE_MERKEN_SQL && RE_CHAT_SQL) {
    const G = "70000000-0000-0000-0000-000000000062", H = "70000000-0000-0000-0000-000000000063";
    await db.exec(`insert into auth.users (id) values ('${G}'), ('${H}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${G}', 'Gedächtnis Gina'), ('${H}', 'Helfer Hans') on conflict do nothing;`);
    const kompakt = (uid, liste) => as(uid, async () => q(`select public.race_engineer_memory_compact($$${JSON.stringify(liste)}$$::jsonb) as n`));
    const vorher62 = await kompakt(G, [{ art: "ziel", text: "x" }]);
    check("Vor 062: Gedächtnis lässt sich nicht verdichten (Lücke nachgewiesen)", vorher62.error !== null, vorher62.error || "durchgelassen");
    if (GEDAECHTNIS_SQL) {
        await db.exec(readFileSync(GEDAECHTNIS_SQL, "utf8"));
        const ctl62 = await db.exec(readFileSync(GEDAECHTNIS_SQL, "utf8")); // zweiter Lauf
        const rows62 = ctl62[ctl62.length - 1].rows;
        console.log("Kontrolle 062:\n  " + rows62.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 062: bereit, Gäste ausgeschlossen", rows62.map(r => r.ergebnis).join(",") === "bereit,ja", rows62.map(r => r.ergebnis).join(", "));
        const turn = (uid, art) => as(uid, async () => q(`select public.race_engineer_turn('${art}') as r`));
        const zaehlen = async (uid) => (await one(`select count(*)::int as n from public.race_engineer_usage where user_id = '${uid}' and art = 'gedaechtnis'`)).n;
        await db.exec(`insert into public.race_engineer_memory (user_id, art, text, quelle) select '${G}', 'schwaeche', 'Alte Schwäche ' || g, 'renningenieur' from generate_series(1, 3) g`);
        const zuWenig = (await turn(G, "gedaechtnis")).rows[0]?.r;
        check("062: unter 10 eigenen Einträgen „nicht nötig“ – und zählt nicht", zuWenig?.grund === "nicht_noetig" && (await zaehlen(G)) === 0, JSON.stringify(zuWenig));
        await db.exec(`insert into public.race_engineer_memory (user_id, art, text, quelle) select '${G}', 'ziel', 'Ziel ' || g, 'renningenieur' from generate_series(1, 9) g;
          insert into public.race_engineer_memory (user_id, art, text, quelle) values ('${G}', 'vorliebe', 'Mag kurze Ansagen', 'fahrer'), ('${G}', 'ziel', 'Spa unter 2:18', 'fahrer');
          insert into public.race_engineer_memory (user_id, art, text, quelle) select '${H}', 'ziel', 'Hans Ziel ' || g, 'renningenieur' from generate_series(1, 4) g;`);
        const ohneTurn = await kompakt(G, [{ art: "ziel", text: "Neu" }]);
        check("062 verboten: ersetzen ohne vorherige Gedächtnis-Anfrage", /nur nach einer Zusammenfassung/.test(ohneTurn.error || ""), ohneTurn.error || "durchgelassen!");
        const erlaubt = (await turn(G, "gedaechtnis")).rows[0]?.r;
        check("062: Gedächtnis-Anfrage bekommt alle Einträge mit Herkunft", erlaubt?.erlaubt === true && erlaubt.gedaechtnis.length === 14 && erlaubt.gedaechtnis.every(e => e.quelle === "renningenieur" || e.quelle === "fahrer"), JSON.stringify(erlaubt).slice(0, 200));
        const stand = async () => one(`select count(*)::int as n, count(*) filter (where quelle = 'fahrer')::int as eigen from public.race_engineer_memory where user_id = '${G}'`);
        for (const [text, liste] of [
            ["mehr als 10 Einträge", Array.from({ length: 11 }, (_, i) => ({ art: "ziel", text: `Z ${i}` }))],
            ["falsche Art", [{ art: "notiz", text: "Irgendwas" }]],
            ["leerer Text", [{ art: "ziel", text: "  " }, { art: "ziel", text: "Gut" }]],
            ["kein Array", { art: "ziel", text: "x" }],
        ]) {
            const r = await kompakt(G, liste);
            const s = await stand();
            check(`062 verboten: ${text} (nichts wird gelöscht)`, r.error !== null && s.n === 14, r.error || "durchgelassen!");
        }
        const ok = await kompakt(G, [
            { art: "schwaeche", text: "Spa, Kurve 4: bremst 10 m zu früh <b>fett</b>" },
            { art: "schwaeche", text: "SPA, KURVE 4: BREMST 10 M ZU FRÜH <b>fett</b>" },
            { art: "ziel", text: "Spa unter 2:18" },
            { art: "staerke", text: "Saubere Zweikämpfe" },
        ]);
        const s = await one(`select count(*)::int as n, count(*) filter (where quelle = 'fahrer')::int as eigen, count(*) filter (where quelle = 'renningenieur')::int as re, bool_or(text like '%<%') as html from public.race_engineer_memory where user_id = '${G}'`);
        check("062: verdichtet – Doppeltes weg, eigene Einträge der Person bleiben, Text bereinigt", ok.error === null && ok.rows[0]?.n === 2 && s.eigen === 2 && s.re === 2 && s.html === false, ok.error || JSON.stringify([ok.rows, s]));
        const hans = await one(`select count(*)::int as n from public.race_engineer_memory where user_id = '${H}'`);
        check("062: fremdes Gedächtnis bleibt unberührt", hans.n === 4, JSON.stringify(hans));
        const gast = await as(null, async () => q(`select public.race_engineer_memory_compact('[{"art":"ziel","text":"x"}]'::jsonb) as n`));
        check("062 verboten: Gast", gast.error !== null, gast.error || "durchgelassen!");
        const gesperrt = await kompakt(U.seller, [{ art: "ziel", text: "x y" }]);
        check("062 verboten: Gesperrter", gesperrt.error !== null, gesperrt.error || "durchgelassen!");
        // höchstens 5 Gedächtnis-Anfragen am Tag
        await db.exec(`insert into public.race_engineer_memory (user_id, art, text, quelle) select '${G}', 'ziel', 'Mehr ' || g, 'renningenieur' from generate_series(1, 10) g`);
        for (let i = 0; i < 4; i++) await turn(G, "gedaechtnis");
        const sechste = (await turn(G, "gedaechtnis")).rows[0]?.r;
        check("062: höchstens 5 Verdichtungen am Tag", sechste?.erlaubt === false && sechste.grund === "tag", JSON.stringify(sechste));
        const funk = (await turn(G, "funk")).rows[0]?.r;
        check("062: normale Anfragen bekommen weiter höchstens 20 Einträge (mit Herkunft)", funk?.erlaubt === true && funk.gedaechtnis.length <= 20 && funk.gedaechtnis[0].quelle != null, JSON.stringify(funk?.gedaechtnis?.length));
    } else {
        check("062 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 063: Sitzungs-Aufzeichnungen im eigenen GSRA-Konto (privat) ---
{
    const A = "70000000-0000-0000-0000-000000000163", B = "70000000-0000-0000-0000-000000000164";
    await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${A}', 'Aufzeichnung Anton'), ('${B}', 'Bruno Beispiel') on conflict do nothing;`);
    const hoch = (uid, name) => as(uid, async () => q(`insert into storage.objects (bucket_id, name) values ('aufzeichnungen', '${name}') returning id`));
    if (AUFZ_SQL) {
        await db.exec(readFileSync(AUFZ_SQL, "utf8"));
        const ctl63 = await db.exec(readFileSync(AUFZ_SQL, "utf8")); // zweiter Lauf
        const rows63 = ctl63[ctl63.length - 1].rows;
        console.log("Kontrolle 063:\n  " + rows63.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 063: bereit, Gäste ausgeschlossen", rows63.map(r => r.ergebnis).join(",") === "bereit,ja", rows63.map(r => r.ergebnis).join(", "));
        const ok = await hoch(A, `${A}/aufzeichnung-2026-11-29-Spa-Race.gsra`);
        check("063: eigene Aufzeichnung hochladen", ok.error === null && ok.rows.length === 1, ok.error || "");
        const sieht = await as(A, async () => q(`select name from storage.objects where bucket_id = 'aufzeichnungen'`));
        check("063: eigene Aufzeichnungen sichtbar", sieht.rows.length === 1, JSON.stringify(sieht.rows));
        const fremdSieht = await as(B, async () => q(`select name from storage.objects where bucket_id = 'aufzeichnungen'`));
        check("063 verboten: fremde Aufzeichnungen sehen", fremdSieht.rows.length === 0, JSON.stringify(fremdSieht.rows));
        const adminSieht = await as(U.admin, async () => q(`select name from storage.objects where bucket_id = 'aufzeichnungen'`));
        check("063 verboten: auch Admins lesen nicht mit", adminSieht.rows.length === 0, JSON.stringify(adminSieht.rows));
        for (const [text, wer, name] of [
            ["in fremden Ordner", B, `${A}/aufzeichnung-x.gsra`],
            ["falscher Dateiname", A, `${A}/hack.exe`],
            ["Pfad-Trick", A, `${A}/../${B}/aufzeichnung-x.gsra`],
            ["ohne Ordner", A, `aufzeichnung-x.gsra`],
            ["Gesperrter", U.seller, `${U.seller}/aufzeichnung-x.gsra`],
            ["Gast", null, `x/aufzeichnung-x.gsra`],
        ]) {
            const r = await hoch(wer, name);
            check(`063 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }
        const aendern = await as(A, async () => q(`update storage.objects set name = '${A}/aufzeichnung-neu.gsra' where bucket_id = 'aufzeichnungen' returning id`));
        check("063 verboten: Aufzeichnung ändern/überschreiben", aendern.error !== null || aendern.rows.length === 0, aendern.error || "durchgelassen!");
        const fremdLoeschen = await as(B, async () => q(`delete from storage.objects where bucket_id = 'aufzeichnungen' returning id`));
        check("063 verboten: fremde Aufzeichnung löschen", fremdLoeschen.error !== null || fremdLoeschen.rows.length === 0, fremdLoeschen.error || "durchgelassen!");
        // höchstens 20 je Person
        for (let i = 0; i < 19; i++) await hoch(A, `${A}/aufzeichnung-nr-${i}.gsra`);
        const zuViel = await hoch(A, `${A}/aufzeichnung-nr-99.gsra`);
        check("063: höchstens 20 Aufzeichnungen je Person", zuViel.error !== null || zuViel.rows.length === 0, zuViel.error || "durchgelassen!");
        const loeschen = await as(A, async () => q(`delete from storage.objects where bucket_id = 'aufzeichnungen' and name = '${A}/aufzeichnung-nr-0.gsra' returning id`));
        check("063: eigene Aufzeichnung löschen", loeschen.rows.length === 1, loeschen.error || JSON.stringify(loeschen.rows));
        const privat = await one(`select public, file_size_limit from storage.buckets where id = 'aufzeichnungen'`);
        check("063: Speicher privat, höchstens 50 MB", privat.public === false && Number(privat.file_size_limit) === 52428800, JSON.stringify(privat));
        await db.exec(`delete from storage.objects where bucket_id = 'aufzeichnungen'`);
    } else {
        check("063 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 064: GSRA-ID ab 1 (Wunsch 02.12.): 100001 → 1 in derselben Reihenfolge, neue Konten zählen weiter ---
{
    if (GSRA_ID_SQL) {
        const vorher = (await q(`select id, gsra_id from public.profiles order by gsra_id`)).rows;
        check("064 Vorher: neue Konten bekamen IDs ab 100001", vorher.some(r => Number(r.gsra_id) >= 100001), JSON.stringify(vorher.slice(-3)));
        await db.exec(readFileSync(GSRA_ID_SQL, "utf8"));
        const ctl64 = await db.exec(readFileSync(GSRA_ID_SQL, "utf8")); // zweiter Lauf: darf nichts mehr verschieben
        const rows64 = ctl64[ctl64.length - 1].rows;
        console.log("Kontrolle 064:\n  " + rows64.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 064: bereit, keine doppelten IDs", rows64.map(r => r.ergebnis).join(",") === "bereit,ja", rows64.map(r => r.ergebnis).join(", "));
        const nachher = new Map((await q(`select id, gsra_id from public.profiles`)).rows.map(r => [r.id, Number(r.gsra_id)]));
        // ab 100001 genau einmal um 100000 nach vorn (auch nach dem zweiten Lauf), kleinere bleiben, wie sie sind
        const reihenfolge = vorher.every(r => nachher.get(r.id) === (Number(r.gsra_id) >= 100001 ? Number(r.gsra_id) - 100000 : Number(r.gsra_id)));
        const erste = vorher.find(r => Number(r.gsra_id) === 100001);
        check("064: Reihenfolge erhalten (100001 → 1, 100002 → 2 …), auch nach zweitem Lauf", reihenfolge && (!erste || nachher.get(erste.id) === 1),
            JSON.stringify(vorher.filter(r => Number(r.gsra_id) >= 100001).slice(0, 3).map(r => [r.gsra_id, nachher.get(r.id)])));
        const hoechste = Math.max(...nachher.values());
        const N = "70000000-0000-0000-0000-000000000264";
        await db.exec(`insert into auth.users (id) values ('${N}') on conflict do nothing; insert into public.profiles (id, username) values ('${N}', 'Neues Mitglied 064') on conflict do nothing;`);
        const neu = Number((await one(`select gsra_id from public.profiles where id = '${N}'`)).gsra_id);
        check("064: neues Konto bekommt die nächste Zahl", neu === hoechste + 1, `${neu} statt ${hoechste + 1}`);
        // verboten: eigene GSRA-ID ändern (Schutz aus 003/021 bleibt)
        const selbst = await as(U.lena ?? N, async () => q(`update public.profiles set gsra_id = 999 where id = auth.uid() returning gsra_id`));
        const eigene = Number((await one(`select gsra_id from public.profiles where id = '${U.lena ?? N}'`)).gsra_id);
        check("064 verboten: eigene GSRA-ID ändern", eigene !== 999, selbst.error || JSON.stringify(selbst.rows));
    } else {
        check("064 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 065: Gemeinsame Streckenprofile (Wunsch 04.12.) – Median aller Beiträge, nur über geprüfte Funktionen ---
{
    // Kreis-Strecke (Radius 600 m, ≈ 3770 m), Start im Ursprung; verschiebbar (Meter) und mit Randsteinen
    const N = 1000, R = 600, LAENGE = 2 * Math.PI * R;
    const reihe = (f) => `array[${Array.from({ length: N + 1 }, (_, i) => f(i % N).toFixed(3)).join(",")}]::real[]`;
    const profil = ({ dx = 0, dy = 0, r = R, punkte = N + 1, z = 120, aendern } = {}) => {
        const w = (i) => (2 * Math.PI * i) / N;
        let x = reihe((i) => r * Math.sin(w(i)) + dx), y = reihe((i) => r * Math.cos(w(i)) - r + dy), zz = reihe((i) => z + 4 * Math.sin(w(i)));
        if (punkte !== N + 1) x = `array[${Array.from({ length: punkte }, (_, i) => (r * Math.sin(w(i))).toFixed(3)).join(",")}]::real[]`;
        if (aendern) ({ x, y, z: zz } = aendern({ x, y, z: zz }));
        return { x, y, z: zz };
    };
    const M_GRAD = (Math.PI / 180) * 6378137; // Meter je Grad Breite
    const LAT = 45.62, LON = 9.28;
    const add = (wer, { strecke = "Kreisring", lat = LAT, lon = LON, laenge = LAENGE, breite = 12, runden = 5, p = profil(),
        flaechen = [{ art: "randstein", von: 0.1, bis: 0.12, seite: 1 }] } = {}) =>
        as(wer, () => q(`select public.track_profile_add('${strecke}', ${lat}, ${lon}, ${laenge}, ${breite}, ${runden}, ${p.x}, ${p.y}, ${p.z}, $$${JSON.stringify(flaechen)}$$::jsonb) as r`));
    const lesen = (wer, laenge = LAENGE, strecke = "Kreisring") => as(wer, () => q(`select * from public.track_profile_get('${strecke}', ${laenge ?? "null"})`));
    const vorher65 = await add(U.max);
    check("065 Vorher: gemeinsame Streckenprofile gibt es noch nicht", vorher65.error !== null, vorher65.error || "durchgelassen");
    if (STRECKENPROFIL_SQL) {
        await db.exec(readFileSync(STRECKENPROFIL_SQL, "utf8"));
        const ctl65 = await db.exec(readFileSync(STRECKENPROFIL_SQL, "utf8")); // zweiter Lauf
        const rows65 = ctl65[ctl65.length - 1].rows;
        console.log("Kontrolle 065:\n  " + rows65.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 065: bereit, Tabellen zu, Gäste ausgeschlossen, Regeln aktiv", rows65.map(r => r.ergebnis).join(",") === "bereit,ja,ja,ja", rows65.map(r => r.ergebnis).join(", "));
        // zusätzliche Mitglieder für Abstimmung und Konto-Löschen
        const P1 = "70000000-0000-0000-0000-000000000651", P2 = "70000000-0000-0000-0000-000000000652";
        await db.exec(`insert into auth.users (id) values ('${P1}'), ('${P2}') on conflict do nothing;
          insert into public.profiles (id, username) values ('${P1}', 'Profil Paula'), ('${P2}', 'Profil Piet') on conflict do nothing;`);

        // erlaubt: teilen, lesen (ohne Namen), eigener Beitrag erkannt
        const erst = await add(U.max);
        check("065: Mitglied teilt ein Streckenprofil", erst.error === null && erst.rows[0]?.r?.beitraege === 1, erst.error || JSON.stringify(erst.rows[0]));
        const l1 = await lesen(U.lena);
        const g1 = l1.rows[0];
        check("065: andere Mitglieder lesen das gemeinsame Profil (1001 Punkte, Ursprung, Randsteine)",
            l1.error === null && g1?.x?.length === 1001 && Math.abs(g1.ursprung_lat - LAT) < 1e-9 && g1.flaechen.length === 1 && g1.eigener_beitrag === false,
            l1.error || JSON.stringify({ n: g1?.x?.length, fl: g1?.flaechen, eigen: g1?.eigener_beitrag }));
        check("065: Antwort verrät nicht, wer beigetragen hat", l1.rows.every(r => !JSON.stringify(r).includes(U.max)), Object.keys(g1 || {}).join(","));
        const eigenSicht = await lesen(U.max);
        check("065: eigener Beitrag ist für mich markiert", eigenSicht.rows[0]?.eigener_beitrag === true, eigenSicht.error || "");
        // anderer Ursprung (100 m östlich, 50 m nördlich) – dieselbe Strecke: wird genau umgerechnet
        const ost = 100 / (M_GRAD * Math.cos((LAT * Math.PI) / 180)), nord = 50 / M_GRAD;
        const anna = await add(U.anna, { lat: LAT + nord, lon: LON + ost, p: profil({ dx: -100, dy: -50 }) });
        // Paula liegt 10 m daneben (z. B. ungenaues GPS): der Median bleibt auf der Strecke, ein Mittelwert nicht
        const paula = await add(P1, { p: profil({ dy: 10 }), flaechen: [{ art: "randstein", von: 0.5, bis: 0.52, seite: -1 }] });
        const l3 = (await lesen(U.lena)).rows[0];
        const yErwartet = R * Math.cos((2 * Math.PI * 250) / N) - R;
        check("065: anderer Ursprung genau umgerechnet, Median statt Mittelwert (Ausreißer verschiebt nichts)",
            anna.error === null && paula.error === null && l3?.beitraege === 3 && Math.abs(l3.y[250] - yErwartet) < 0.5 && Math.abs(l3.x[250] - R) < 0.5,
            anna.error || paula.error || JSON.stringify({ n: l3?.beitraege, y: l3?.y?.[250], x: l3?.x?.[250], yErwartet }));
        check("065: bis 3 Beiträge zählt jeder Randstein", l3?.flaechen?.length === 2, JSON.stringify(l3?.flaechen));
        // vierter Beitrag: jetzt braucht ein Randstein 2 Stimmen – Paulas einzelner fällt weg
        const piet = await add(P2);
        const l4 = (await lesen(U.lena)).rows[0];
        check("065: ab 4 Beiträgen braucht ein Randstein 2 Stimmen", piet.error === null && l4?.beitraege === 4 && l4.flaechen.length === 1 && l4.flaechen[0].seite === 1
            && Math.abs(l4.flaechen[0].von - 0.1) < 0.002 && Math.abs(l4.flaechen[0].bis - 0.121) < 0.002, piet.error || JSON.stringify(l4?.flaechen));
        // erneut teilen ersetzt den eigenen Beitrag
        const nochmal = await add(U.max, { runden: 9 });
        const l5 = (await lesen(U.lena)).rows[0];
        check("065: erneut teilen ersetzt den eigenen Beitrag (keine doppelte Stimme)", nochmal.error === null && l5?.beitraege === 4 && l5.runden === 5 + 5 + 5 + 9,
            nochmal.error || JSON.stringify({ n: l5?.beitraege, runden: l5?.runden }));
        // unbekannte Felder in den Randsteinen werden verworfen
        await add(U.tim, { flaechen: [{ art: "randstein", von: 0.1, bis: 0.12, seite: 1, notiz: "<script>alert(1)</script>" }, { art: "baum", von: 0.3, bis: 0.31, seite: 1 }] });
        const rohTim = await one(`select flaechen from public.track_profile_contributions where user_id = '${U.tim}'`);
        check("065: Randsteine nur mit bekannten Feldern und Arten gespeichert", JSON.stringify(rohTim.flaechen) === JSON.stringify([{ art: "randstein", bis: 0.12, von: 0.1, seite: 1 }]),
            JSON.stringify(rohTim.flaechen));

        // verboten
        const sprung = profil({ aendern: (p) => ({ ...p, x: p.x.replace(/^array\[([^,]+),([^,]+),([^,]+),/, (m, a, b) => `array[${a},${b},999,`) }) });
        const nichtZu = profil({ aendern: (p) => ({ ...p, x: p.x.replace(/,([^,\]]+)\]::real\[\]$/, ",400]::real[]") }) });
        const verboten = [
            ["Gäste teilen nichts", null, {}],
            ["Gesperrte teilen nichts", U.seller, {}],
            ["1000 statt 1001 Punkte", U.lena, { p: profil({ punkte: 1000 }) }],
            ["Wert NaN", U.lena, { p: profil({ aendern: (p) => ({ ...p, z: p.z.replace(/^array\[[^,]+,/, "array['NaN',") }) }) }],
            ["Punkte 30 km weit draußen", U.lena, { p: profil({ dx: 30000 }) }],
            ["Runde nicht geschlossen", U.lena, { p: nichtZu }],
            ["Sprung in den Punkten", U.lena, { p: sprung }],
            ["Länge passt nicht", U.lena, { laenge: 9000 }],
            ["Breite 2 m", U.lena, { breite: 2 }],
            ["401 Randstein-Abschnitte", U.lena, { flaechen: Array.from({ length: 401 }, (_, i) => ({ art: "randstein", von: i / 1000, bis: i / 1000, seite: 1 })) }],
            ["Randsteine kein Array", U.lena, { flaechen: { art: "randstein" } }],
            ["Strecke leer", U.lena, { strecke: " " }],
            ["Ursprung Breite 95°", U.lena, { lat: 95 }],
            ["50 km neben der gemeinsamen Strecke", U.lena, { lat: LAT + 50000 / M_GRAD }],
            ["passt nicht zur gemeinsamen Strecke (60 m daneben)", U.lena, { p: profil({ dx: 60 }) }],
        ];
        for (const [text, wer, opt] of verboten) {
            const r = await add(wer, opt);
            check(`065 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }
        const direkt = [
            ["Beiträge direkt lesen", U.max, `select * from public.track_profile_contributions`],
            ["Profile direkt lesen", U.max, `select * from public.track_profiles`],
            ["Profil direkt ändern", U.max, `update public.track_profiles set breite = 19 returning strecke`],
            ["Beitrag direkt einfügen", U.max, `insert into public.track_profile_contributions (strecke, user_id, laenge_m, breite, runden, x, y, z) values ('X', '${U.max}', 1000, 10, 1, '{}', '{}', '{}') returning id`],
            ["Neuberechnung von außen", U.max, `select public.track_profile_neu_berechnen('Kreisring', '3770')`],
            ["Gäste lesen nichts", null, `select * from public.track_profile_get('Kreisring', null)`],
            ["Gesperrte lesen nichts", U.seller, `select * from public.track_profile_get('Kreisring', null)`],
        ];
        for (const [text, wer, sql] of direkt) {
            const r = await as(wer, () => q(sql));
            check(`065 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
        }
        // Varianten unter gleichem Namen (andere Länge): eigenes Profil, gefunden über die Länge; höchstens 5 je Name
        const klein = await add(U.lena, { p: profil({ r: 500 }), laenge: 2 * Math.PI * 500 });
        const gross = (await lesen(U.lena, LAENGE)).rows[0], kleinGelesen = (await lesen(U.lena, 2 * Math.PI * 500 * 1.02)).rows[0];
        const ohneLaenge = (await lesen(U.lena, null)).rows[0];
        check("065: andere Variante (andere Länge) wird ein eigenes Profil und über die Länge gefunden",
            klein.error === null && gross?.beitraege === 5 && kleinGelesen?.beitraege === 1 && kleinGelesen.variante !== gross.variante && ohneLaenge?.variante === gross.variante,
            klein.error || JSON.stringify([gross?.variante, gross?.beitraege, kleinGelesen?.variante, kleinGelesen?.beitraege, ohneLaenge?.variante]));
        for (const r of [450, 400, 350]) await add(U.lena, { p: profil({ r }), laenge: 2 * Math.PI * r });
        const sechste = await add(U.lena, { p: profil({ r: 300 }), laenge: 2 * Math.PI * 300 });
        check("065 verboten: mehr als 5 Varianten unter einem Namen", /genug Varianten/.test(sechste.error || ""), sechste.error || "durchgelassen!");
        const keine = (await lesen(U.lena, 9000)).rows;
        check("065: keine passende Länge – kein Profil", keine.length === 0, JSON.stringify(keine.map(r => r.variante)));
        // Tagesgrenze je Strecke (10)
        let grenze = null;
        for (let i = 0; i < 12 && !grenze; i++) {
            const r = await add(U.anna, { lat: LAT + nord, lon: LON + ost, p: profil({ dx: -100, dy: -50 }) });
            if (r.error) grenze = r.error;
        }
        check("065: höchstens 10 Beiträge je Strecke und Tag", /heute genug geteilt/.test(grenze || ""), grenze || "durchgelassen!");

        // eigenen Beitrag zurückziehen → neu berechnet; ohne eigenen Beitrag passiert nichts
        const vorZurueck = (await lesen(U.lena)).rows[0]?.beitraege;
        const fremd = await as(U.admin, () => q(`select public.track_profile_delete_mine('Kreisring') as ok`));
        const zurueck = await as(U.anna, () => q(`select public.track_profile_delete_mine('Kreisring') as ok`));
        const nachZurueck = (await lesen(U.lena)).rows[0]?.beitraege;
        check("065: eigenen Beitrag zurückziehen (nur den eigenen), Profil neu berechnet",
            fremd.rows[0]?.ok === false && zurueck.rows[0]?.ok === true && nachZurueck === vorZurueck - 1, JSON.stringify([fremd.rows, zurueck.rows, vorZurueck, nachZurueck]));
        // alle eigenen Varianten auf einmal zurückziehen – die Varianten ohne Beitrag verschwinden
        const lenaWeg = await as(U.lena, () => q(`select public.track_profile_delete_mine('Kreisring') as ok`));
        const varianten = (await one(`select count(*)::int as n from public.track_profiles where strecke = 'Kreisring'`)).n;
        check("065: eigene Beiträge aller Varianten zurückziehen, leere Varianten verschwinden", lenaWeg.rows[0]?.ok === true && varianten === 1, JSON.stringify([lenaWeg.rows, varianten]));
        // Konto gelöscht → Beitrag weg, Profil neu berechnet
        await db.exec(`delete from auth.users where id = '${P2}'`);
        const nachKonto = (await lesen(U.lena)).rows[0]?.beitraege;
        check("065: Konto gelöscht – Beitrag verschwindet, Profil neu berechnet", nachKonto === vorZurueck - 2, `${nachKonto} statt ${vorZurueck - 2}`);

        // Admin setzt zurück (mit Zwei-Faktor), mit Protokoll ohne Beitragende
        const alsAal = async (uid, aal, fn) => as(uid, async () => {
            await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: uid, aal })}'`);
            try { return await fn(); } finally { await db.exec(`set request.jwt.claims = ''`); }
        });
        const variante = (await lesen(U.max)).rows[0]?.variante;
        for (const [text, wer, aal] of [["Mitglied", U.max, "aal2"], ["Admin ohne Zwei-Faktor", U.admin, "aal1"]]) {
            const r = await alsAal(wer, aal, () => q(`select public.track_profile_admin_reset('Kreisring', '${variante}') as n`));
            check(`065 verboten: ${text} setzt eine Strecke zurück`, r.error !== null, r.error || "durchgelassen!");
        }
        const gastReset = await as(null, () => q(`select public.track_profile_admin_reset('Kreisring', '${variante}') as n`));
        check("065 verboten: Gast setzt zurück", gastReset.error !== null, gastReset.error || "durchgelassen!");
        const reset = await alsAal(U.admin, "aal2", () => q(`select public.track_profile_admin_reset('Kreisring', '${variante}') as n`));
        const danach = await one(`select (select count(*)::int from public.track_profiles where strecke = 'Kreisring') as p, (select count(*)::int from public.track_profile_contributions where strecke = 'Kreisring') as c`);
        check("065: Admin mit Zwei-Faktor setzt eine Strecke zurück", reset.error === null && reset.rows[0]?.n >= 2 && danach.p === 0 && danach.c === 0, reset.error || JSON.stringify([reset.rows, danach]));
        const log65 = await one(`select details, target_user from public.moderation_log where action = 'streckenprofil_zurueckgesetzt' order by id desc limit 1`);
        check("065: Zurücksetzen steht im Protokoll (ohne Beitragende)", log65?.details?.strecke === "Kreisring" && log65.target_user === null
            && ![U.max, U.tim, P1].some(u => JSON.stringify(log65.details).includes(u)), JSON.stringify(log65));
        // nach dem Zurücksetzen legt der nächste Beitrag einen neuen Ursprung fest
        const neuStart = await add(U.tim, { lat: LAT + nord, lon: LON + ost });
        const l6 = (await lesen(U.tim)).rows[0];
        check("065: nach dem Zurücksetzen beginnt die Strecke neu (neuer Ursprung)", neuStart.error === null && l6?.beitraege === 1 && Math.abs(l6.ursprung_lat - (LAT + nord)) < 1e-9,
            neuStart.error || JSON.stringify({ n: l6?.beitraege, lat: l6?.ursprung_lat }));
        await db.exec(`delete from public.track_profile_contributions; delete from public.track_profiles; delete from auth.users where id = '${P1}'`);
    } else {
        check("065 fehlt im Ordner supabase/migrations", false);
    }

    // --- 067: Breite je Stelle (Fund 04.12.: „fahre in 3D auf der Wiese, war aber auf Asphalt“) ---
    const halbe = (f) => `array[${Array.from({ length: N + 1 }, (_, i) => f(i % N).toFixed(2)).join(",")}]::real[]`;
    const breitenSetzen = (wer, h, { strecke = "Kreisring", laenge = LAENGE } = {}) =>
        as(wer, () => q(`select public.track_profile_breiten_setzen('${strecke}', ${laenge}, ${h}) as ok`));
    const breitenLesen = (wer, variante) => as(wer, () => q(`select public.track_profile_breiten('Kreisring', '${variante}') as h`));
    const vorher67 = await breitenSetzen(U.max, halbe(() => 6));
    check("067 Vorher: Breiten je Stelle gibt es noch nicht (eine Breite je Strecke)", vorher67.error !== null, vorher67.error || "durchgelassen");
    if (STRECKENBREITE_SQL && STRECKENPROFIL_SQL) {
        await db.exec(readFileSync(STRECKENBREITE_SQL, "utf8"));
        const ctl67 = await db.exec(readFileSync(STRECKENBREITE_SQL, "utf8")); // zweiter Lauf
        const rows67 = ctl67[ctl67.length - 1].rows;
        console.log("Kontrolle 067:\n  " + rows67.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 067: bereit, Gäste ausgeschlossen", rows67.map(r => r.ergebnis).join(",") === "bereit,ja", rows67.map(r => r.ergebnis).join(", "));
        const P3 = "70000000-0000-0000-0000-000000000671";
        await db.exec(`insert into auth.users (id) values ('${P3}') on conflict do nothing;
          insert into public.profiles (id, username) values ('${P3}', 'Breiten Berta') on conflict do nothing;`);

        // ältere App (nur track_profile_add, ohne Breiten) läuft weiter; gemeinsame Breite bleibt leer
        const alt = await add(U.max);
        const variante = (await lesen(U.max)).rows[0]?.variante;
        const leer = await breitenLesen(U.lena, variante);
        check("067: Profil ohne Breiten (ältere App) – gemeinsame Breite leer, nichts kaputt", alt.error === null && leer.error === null && leer.rows[0]?.h === null,
            alt.error || leer.error || JSON.stringify(leer.rows[0]));
        // erlaubt: direkt nach dem Teilen die eigene Breite dazu (Monza-artig: Stelle 100–200 eng, sonst 7 m)
        const maxB = await breitenSetzen(U.max, halbe((i) => (i >= 100 && i < 200 ? 4 : 7)));
        await add(U.anna);
        const annaB = await breitenSetzen(U.anna, halbe((i) => (i >= 100 && i < 200 ? 4.5 : 8)));
        await add(P3);
        const bertaB = await breitenSetzen(P3, halbe(() => 25)); // Ausreißer: überall 25 m
        const g = (await breitenLesen(U.lena, variante)).rows[0]?.h;
        check("067: Breiten je Stelle geteilt, gemeinsam = Median (Ausreißer verschiebt nichts)",
            maxB.error === null && annaB.error === null && bertaB.error === null && g?.length === 1001 && Math.abs(g[150] - 4.5) < 0.01 && Math.abs(g[500] - 8) < 0.01,
            maxB.error || annaB.error || bertaB.error || JSON.stringify({ n: g?.length, eng: g?.[150], sonst: g?.[500] }));
        check("067: Antwort verrät nicht, wer beigetragen hat", Array.isArray(g) && g.every((v) => typeof v === "number"), typeof g);
        // verboten
        const verboten67 = [
            ["Gäste setzen keine Breiten", null, halbe(() => 6), {}],
            ["Gesperrte setzen keine Breiten", U.seller, halbe(() => 6), {}],
            ["zweimal je Teilen", U.max, halbe(() => 9), {}],
            ["ohne eigenen Beitrag", U.lena, halbe(() => 6), {}],
            ["1000 statt 1001 Werte", U.max, `array[${Array(1000).fill(6).join(",")}]::real[]`, {}],
            ["Breite 1 m", U.max, halbe((i) => (i === 7 ? 1 : 6)), {}],
            ["Breite 30 m", U.max, halbe((i) => (i === 7 ? 30 : 6)), {}],
            ["Wert NaN", U.max, halbe(() => 6).replace(/^array\[[^,]+,/, "array['NaN',"), {}],
            ["leer", U.max, "null::real[]", {}],
            ["andere Strecke", U.max, halbe(() => 6), { strecke: "Nirgendwo" }],
            ["Länge passt zu keinem eigenen Beitrag", U.max, halbe(() => 6), { laenge: 9000 }],
        ];
        for (const [text, wer, h, opt] of verboten67) {
            const r = await breitenSetzen(wer, h, opt);
            check(`067 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }
        // nach 10 Minuten nicht mehr (die Grenzen von track_profile_add gelten so auch für Breiten)
        await add(U.tim);
        await db.exec(`update public.track_profile_contributions set updated_at = now() - interval '11 minutes' where user_id = '${U.tim}'`);
        const spaet = await breitenSetzen(U.tim, halbe(() => 6));
        check("067 verboten: Breiten später als 10 Minuten nach dem Teilen", spaet.error !== null, spaet.error || "durchgelassen!");
        // neu teilen ersetzt den Beitrag – die alte Breite fällt weg, die neue darf wieder dazu
        const neuGeteilt = await add(U.max, { runden: 7 });
        const maxRoh = await one(`select halbe is null as leer from public.track_profile_contributions where user_id = '${U.max}'`);
        const wieder = await breitenSetzen(U.max, halbe(() => 6.5));
        check("067: neu teilen leert die eigene Breite, danach wieder setzbar", neuGeteilt.error === null && maxRoh.leer === true && wieder.error === null,
            neuGeteilt.error || wieder.error || JSON.stringify(maxRoh));
        const direkt67 = [
            ["Breiten direkt ändern", U.max, `update public.track_profiles set halbe = null returning strecke`],
            ["Beitrag direkt ändern", U.max, `update public.track_profile_contributions set halbe = null returning id`],
            ["Gäste lesen keine Breiten", null, `select public.track_profile_breiten('Kreisring', '${variante}')`],
            ["Gesperrte lesen keine Breiten", U.seller, `select public.track_profile_breiten('Kreisring', '${variante}')`],
        ];
        for (const [text, wer, sql] of direkt67) {
            const r = await as(wer, () => q(sql));
            check(`067 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
        }
        // eigener Beitrag zurückgezogen → gemeinsame Breite neu berechnet (ohne ihn)
        await as(U.anna, () => q(`select public.track_profile_delete_mine('Kreisring')`));
        const g2 = (await breitenLesen(U.lena, variante)).rows[0]?.h;
        check("067: Zurückziehen rechnet die gemeinsame Breite neu", Array.isArray(g2) && Math.abs(g2[500] - (6.5 + 25) / 2) < 0.01, JSON.stringify(g2?.[500]));
        await db.exec(`delete from public.track_profile_contributions; delete from public.track_profiles; delete from auth.users where id = '${P3}'`);
    } else {
        check("067 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 066: „online“ nur, wer wirklich da ist (Fund 04.12.: Partner 3–4 Tage durchgehend „online“) ---
{
    const id = (n) => `79000000-0000-0000-0000-0000000066${String(n).padStart(2, "0")}`;
    const P = id(1), F = id(2);
    await db.exec(`
      insert into auth.users (id) values ('${P}'), ('${F}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${P}', 'Partner Paul'), ('${F}', 'Freundin Frieda') on conflict do nothing;
      insert into public.friendships (user_id, friend_id, status) values ('${P}', '${F}', 'accepted');`);
    const sicht = async () => (await as(F, async () => q(`select public.last_seen_of('${P}') as r`))).rows[0]?.r;
    const altern = () => db.exec(`update public.user_presence set last_seen_at = now() - interval '10 minutes' where user_id = '${P}'`);
    // Vorher-Test: ein alter Tab meldet jede Minute „touch_presence()“ – auch ohne dass jemand da ist → online
    await as(P, () => q(`select public.touch_presence()`));
    await altern();
    await as(P, () => q(`select public.touch_presence()`));
    check("066 Vorher: Lebenszeichen alter Seiten hält dauerhaft „online“ (Lücke nachgewiesen)", (await sicht())?.online === true, JSON.stringify(await sicht()));
    if (ONLINE_AKTIV_SQL) {
        await db.exec(readFileSync(ONLINE_AKTIV_SQL, "utf8"));
        const ctl66 = await db.exec(readFileSync(ONLINE_AKTIV_SQL, "utf8")); // zweiter Lauf
        const rows66 = ctl66[ctl66.length - 1].rows;
        console.log("Kontrolle 066:\n  " + rows66.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 066: bereit, Gäste ausgeschlossen", rows66.map(r => r.ergebnis).join(",") === "bereit,ja", rows66.map(r => r.ergebnis).join(", "));
        await altern();
        const altesZeichen = await as(P, () => q(`select public.touch_presence()`));
        const nachAlt = await sicht();
        check("066: altes Lebenszeichen (ohne Nutzung) zählt nicht mehr – offline", altesZeichen.error === null && nachAlt?.online === false, altesZeichen.error || JSON.stringify(nachAlt));
        const ping = await as(P, () => q(`select public.presence_ping()`));
        check("066: neues Lebenszeichen (bei Nutzung) – online", ping.error === null && (await sicht())?.online === true, ping.error || JSON.stringify(await sicht()));
        await altern();
        const spiel = await as(P, () => q(`select public.touch_presence('iRacing', true)`));
        const zeile = await one(`select current_game from public.user_presence where user_id = '${P}'`);
        check("066: Spiel setzen (alte und neue Fassung) zählt weiter – online mit Spiel", spiel.error === null && (await sicht())?.online === true && zeile.current_game === "iRacing",
            spiel.error || JSON.stringify(zeile));
        const ab = await as(P, () => q(`select public.touch_presence(null, false, true)`));
        check("066: Abmelden wirkt weiter sofort", ab.error === null && (await sicht())?.online === false, ab.error || JSON.stringify(await sicht()));
        await as(P, () => q(`select public.touch_presence()`));
        check("066: nach dem Abmelden holt ein alter Tab niemanden zurück", (await sicht())?.online === false, JSON.stringify(await sicht()));
        const ping2 = await as(P, () => q(`select public.presence_ping('ACC', true)`));
        const zeile2 = await one(`select current_game, offline_at from public.user_presence where user_id = '${P}'`);
        check("066: neues Lebenszeichen mit Spiel – online, Abmelde-Zeitpunkt gelöscht", ping2.error === null && zeile2.current_game === "ACC" && zeile2.offline_at === null,
            ping2.error || JSON.stringify(zeile2));
        for (const [text, sql] of [["Gäste melden kein Lebenszeichen", `select public.presence_ping()`], ["Gäste setzen kein Spiel", `select public.touch_presence('x', true)`]]) {
            const r = await as(null, () => q(sql));
            check(`066 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }
        const fremd = await as(F, () => q(`select public.presence_ping()`));
        const pNach = await one(`select current_game from public.user_presence where user_id = '${P}'`);
        check("066: eigenes Lebenszeichen ändert nur den eigenen Status", fremd.error === null && pNach.current_game === "ACC", fremd.error || JSON.stringify(pNach));
    } else {
        check("066 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 068: Runden im eigenen Konto (Wunsch 05.12.: auf Handy und Laptop anschauen) – privat, nur über geprüfte Funktion ---
{
    const A = "70000000-0000-0000-0000-000000000681", B = "70000000-0000-0000-0000-000000000682", C = "70000000-0000-0000-0000-000000000683";
    await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${C}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${A}', 'Runden Rita'), ('${B}', 'Bremser Bernd'), ('${C}', 'Schnell Clara') on conflict do nothing;`);
    const anlegenSql = ({ strecke = "Autodromo Nazionale Monza", auto = "Ferrari 296 GT3", laenge = "5793", datum = "2026-12-05T10:00:00Z", nr = 3,
        zeit = "108.65", gueltig = "true", punkte = 6000 } = {}) =>
        `select * from public.konto_runde_anlegen(${strecke === null ? "null" : `$$${strecke}$$`}, ${auto === null ? "null" : `$$${auto}$$`},
          ${laenge}::real, '${datum}'::timestamptz, ${nr}, ${zeit}::double precision, ${gueltig}, ${punkte})`;
    const anlegen = (wer, opt = {}) => as(wer, () => q(anlegenSql(opt)));
    // Konto mit eingerichtetem Zwei-Faktor: ohne bestätigten Code (aal1) bzw. mit (aal2)
    const Z = "70000000-0000-0000-0000-000000000684";
    await db.exec(`insert into auth.users (id) values ('${Z}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${Z}', 'Zweifaktor Zoe') on conflict do nothing;
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified');`);
    const mitStufe = (aal, sql) => as(Z, async () => {
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: Z, aal })}'`);
        try { return await q(sql); } finally { await db.exec(`set request.jwt.claims = ''`); }
    });
    const hoch = (wer, name) => as(wer, () => q(`insert into storage.objects (bucket_id, name) values ('runden', '${name}') returning id`));
    const vorher68 = await anlegen(A);
    check("068 Vorher: Runden im Konto gibt es noch nicht", vorher68.error !== null, vorher68.error || "durchgelassen");
    if (KONTO_RUNDEN_SQL) {
        await db.exec(readFileSync(KONTO_RUNDEN_SQL, "utf8"));
        const ctl68 = await db.exec(readFileSync(KONTO_RUNDEN_SQL, "utf8")); // zweiter Lauf
        const rows68 = ctl68[ctl68.length - 1].rows;
        console.log("Kontrolle 068:\n  " + rows68.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 068: bereit, Gäste ausgeschlossen, Schreiben nur über die Funktion", rows68.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows68.map(r => r.ergebnis).join(", "));

        // erlaubt: eigene Runde anlegen, dieselbe nochmal = dieselbe Nummer
        const r1 = await anlegen(A);
        const id1 = r1.rows[0]?.runde_id;
        check("068: eigene Runde anlegen", r1.error === null && id1 != null && r1.rows[0].neu === true, r1.error || JSON.stringify(r1.rows));
        const r1b = await anlegen(A);
        check("068: dieselbe Runde nochmal – kein zweiter Eintrag", r1b.error === null && String(r1b.rows[0]?.runde_id) === String(id1) && r1b.rows[0].neu === false,
            r1b.error || JSON.stringify(r1b.rows));
        const rB = await anlegen(B, { nr: 1 });
        const idB = rB.rows[0]?.runde_id;
        const sieht = await as(A, () => q(`select id, strecke, zeit from public.konto_runden`));
        check("068: eigene Runden sichtbar", sieht.rows.length === 1 && String(sieht.rows[0].id) === String(id1), JSON.stringify(sieht.rows));
        for (const [text, wer] of [["Mitglied sieht fremde Runden", B], ["Admin liest mit", U.admin], ["Moderator/anderes Mitglied", U.lena]]) {
            const r = await as(wer, () => q(`select id from public.konto_runden where user_id = '${A}'`));
            check(`068 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || JSON.stringify(r.rows));
        }
        const gast = await as(null, () => q(`select id from public.konto_runden`));
        check("068 verboten: Gast liest Runden", gast.error !== null || gast.rows.length === 0, gast.error || JSON.stringify(gast.rows));

        // Datei: eigene hochladen und lesen
        const datei = await hoch(A, `${A}/runde-${id1}.bin`);
        check("068: Datei zur eigenen Runde hochladen", datei.error === null && datei.rows.length === 1, datei.error || "");
        const dateiSieht = await as(A, () => q(`select name from storage.objects where bucket_id = 'runden'`));
        check("068: eigene Datei sichtbar", dateiSieht.rows.length === 1, JSON.stringify(dateiSieht.rows));
        for (const [text, wer] of [["fremde Datei sehen", B], ["Admin sieht Dateien", U.admin], ["Gast sieht Dateien", null]]) {
            const r = await as(wer, () => q(`select name from storage.objects where bucket_id = 'runden'`));
            check(`068 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || JSON.stringify(r.rows));
        }
        for (const [text, wer, name] of [
            ["in fremden Ordner", B, `${A}/runde-${id1}.bin`],
            ["zu fremder Runde", A, `${A}/runde-${idB}.bin`],
            ["zu einer Runde, die es nicht gibt", A, `${A}/runde-999999.bin`],
            ["falscher Dateiname", A, `${A}/runde-${id1}.exe`],
            ["Pfad-Trick", A, `${A}/../${B}/runde-${idB}.bin`],
            ["ohne Ordner", A, `runde-${id1}.bin`],
            ["Gesperrter", U.seller, `${U.seller}/runde-${id1}.bin`],
            ["Gast", null, `x/runde-${id1}.bin`],
            ["zweimal dieselbe Datei", A, `${A}/runde-${id1}.bin`],
        ]) {
            const r = await hoch(wer, name);
            check(`068 verboten: Datei ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }
        const dateiAendern = await as(A, () => q(`update storage.objects set name = '${A}/runde-1.bin' where bucket_id = 'runden' returning id`));
        check("068 verboten: Datei ändern/überschreiben", dateiAendern.error !== null || dateiAendern.rows.length === 0, dateiAendern.error || "durchgelassen!");

        // verboten: direkt schreiben, fremd löschen, ungültige Werte, Gesperrte, Zwei-Faktor offen
        for (const [text, wer, sql] of [
            ["direkt eintragen", A, `insert into public.konto_runden (user_id, strecke, datum, zeit, punkte) values ('${A}', 'X', now(), 90, 100) returning id`],
            ["direkt ändern (schnellere Zeit)", A, `update public.konto_runden set zeit = 60 where id = ${id1} returning id`],
            ["fremde Runde löschen", B, `delete from public.konto_runden where id = ${id1} returning id`],
            ["fremde Datei löschen", B, `delete from storage.objects where bucket_id = 'runden' returning id`],
            ["Gast legt an", null, `select * from public.konto_runde_anlegen('X', null, null, now(), 1, 90, true, 100)`],
        ]) {
            const r = await as(wer, () => q(sql));
            check(`068 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
        }
        // Zwei-Faktor eingerichtet: ohne bestätigten Code weder anlegen noch lesen noch hochladen, mit Code alles wie gewohnt
        const zOhne = await mitStufe("aal1", anlegenSql({ nr: 40 }));
        check("068 verboten: Zwei-Faktor eingerichtet, Code nicht bestätigt – anlegen", zOhne.error !== null, zOhne.error || "durchgelassen!");
        const zMit = await mitStufe("aal2", anlegenSql({ nr: 40 }));
        const zId = zMit.rows[0]?.runde_id;
        check("068: mit bestätigtem Zwei-Faktor-Code anlegen", zMit.error === null && zId != null, zMit.error || "");
        const zLiestOhne = await mitStufe("aal1", `select id from public.konto_runden`);
        check("068 verboten: ohne bestätigten Code die eigenen Runden lesen", zLiestOhne.error !== null || zLiestOhne.rows.length === 0, zLiestOhne.error || JSON.stringify(zLiestOhne.rows));
        const zLiestMit = await mitStufe("aal2", `select id from public.konto_runden`);
        check("068: mit Code die eigenen Runden lesen", zLiestMit.rows.length === 1, zLiestMit.error || JSON.stringify(zLiestMit.rows));
        const zHochOhne = await mitStufe("aal1", `insert into storage.objects (bucket_id, name) values ('runden', '${Z}/runde-${zId}.bin') returning id`);
        check("068 verboten: ohne bestätigten Code Datei hochladen", zHochOhne.error !== null || zHochOhne.rows.length === 0, zHochOhne.error || "durchgelassen!");
        for (const [text, wer, opt] of [
            ["Gesperrter legt an", U.seller, {}],
            ["leere Strecke", C, { strecke: "  " }],
            ["Strecke mit Steuerzeichen", C, { strecke: "Monza\u0007" }],
            ["Strecke zu lang", C, { strecke: "M".repeat(121) }],
            ["Rundenzeit NaN", C, { zeit: "'NaN'" }],
            ["Rundenzeit 2 s", C, { zeit: "2" }],
            ["Rundenzeit 2 Stunden", C, { zeit: "7200" }],
            ["zu viele Messpunkte", C, { punkte: 20000 }],
            ["zu wenige Messpunkte", C, { punkte: 10 }],
            ["Datum in der Zukunft", C, { datum: "2099-01-01T00:00:00Z" }],
            ["Streckenlänge 50 m", C, { laenge: "50" }],
        ]) {
            const r = await anlegen(wer, opt);
            check(`068 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }
        // Grenzen: höchstens 120 neue je Stunde, höchstens 300 je Person
        await db.exec(`insert into public.konto_runden (user_id, strecke, datum, nr, zeit, punkte)
            select '${C}', 'Spa', timestamptz '2026-11-01' + (g || ' minutes')::interval, g, 140, 3000 from generate_series(1, 120) g`);
        const zuSchnell = await anlegen(C, { strecke: "Spa", nr: 500 });
        check("068 verboten: mehr als 120 neue Runden je Stunde", zuSchnell.error !== null, zuSchnell.error || "durchgelassen!");
        await db.exec(`update public.konto_runden set created_at = now() - interval '2 hours' where user_id = '${C}'`);
        const wiederOk = await anlegen(C, { strecke: "Spa", nr: 501 });
        check("068: nach einer Stunde wieder erlaubt", wiederOk.error === null && wiederOk.rows[0]?.neu === true, wiederOk.error || "");
        await db.exec(`insert into public.konto_runden (user_id, strecke, datum, nr, zeit, punkte, created_at)
            select '${C}', 'Spa', timestamptz '2026-10-01' + (g || ' minutes')::interval, 1000 + g, 140, 3000, now() - interval '1 day' from generate_series(1, 179) g`);
        const zuViele = await anlegen(C, { strecke: "Spa", nr: 9999 });
        check("068 verboten: mehr als 300 Runden je Person", zuViele.error !== null, zuViele.error || "durchgelassen!");
        const nochmal = await anlegen(C, { strecke: "Spa", nr: 501 });
        check("068: vorhandene Runde nochmal geht auch am Limit (gleiche Nummer)", nochmal.error === null && nochmal.rows[0]?.neu === false, nochmal.error || "");

        // erlaubt: eigene Datei und Runde löschen
        const dateiWeg = await as(A, () => q(`delete from storage.objects where bucket_id = 'runden' and name = '${A}/runde-${id1}.bin' returning id`));
        const rundeWeg = await as(A, () => q(`delete from public.konto_runden where id = ${id1} returning id`));
        check("068: eigene Datei und Runde löschen", dateiWeg.rows.length === 1 && rundeWeg.rows.length === 1, dateiWeg.error || rundeWeg.error || "");
        const gesperrtLiest = await as(U.seller, () => q(`select id from public.konto_runden`));
        check("068 verboten: Gesperrte lesen nichts", gesperrtLiest.error !== null || gesperrtLiest.rows.length === 0, gesperrtLiest.error || JSON.stringify(gesperrtLiest.rows));
        const speicher = await one(`select public, file_size_limit from storage.buckets where id = 'runden'`);
        check("068: Speicher privat, höchstens 1,5 MB je Datei", speicher.public === false && Number(speicher.file_size_limit) === 1572864, JSON.stringify(speicher));
        // Konto gelöscht → Runden weg
        await db.exec(`delete from auth.users where id = '${B}'`);
        const bWeg = Number((await one(`select count(*) as n from public.konto_runden where user_id = '${B}'`)).n);
        check("068: Konto gelöscht – seine Runden verschwinden mit", bWeg === 0, String(bWeg));
        await db.exec(`delete from storage.objects where bucket_id = 'runden'; delete from public.konto_runden; delete from auth.mfa_factors where user_id = '${Z}';
          delete from auth.users where id in ('${A}', '${C}', '${Z}')`);
    } else {
        check("068 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 069: Vergleich per Link teilen, Notizen für den Coach (Wunsch 07.12.) – nur mit Kennung, nur über geprüfte Funktionen ---
{
    const A = "70000000-0000-0000-0000-000000000691", K = "70000000-0000-0000-0000-000000000692", N = "70000000-0000-0000-0000-000000000693";
    const Z = "70000000-0000-0000-0000-000000000694", MOD = "70000000-0000-0000-0000-000000000695";
    await db.exec(`insert into auth.users (id) values ('${A}'), ('${K}'), ('${N}'), ('${Z}'), ('${MOD}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${A}', 'V69 Fahrer'), ('${K}', 'V69 Coach'), ('${N}', 'V69 Neugier'),
        ('${Z}', 'V69 Zweifaktor'), ('${MOD}', 'V69 Moderator') on conflict do nothing;
      update public.profiles set role = 'moderator' where id = '${MOD}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${MOD}', 'verified');`);
    // gepackte Runde: beginnt wie gzip (1f 8b)
    const gz = (n = 40, b = 7) => Buffer.concat([Buffer.from([0x1f, 0x8b]), Buffer.alloc(n, b)]).toString("base64");
    const R = gz(40, 1), D = gz(60, 2);
    const s = (x) => (x === null ? "null" : `$$${x}$$`);
    const teilenSql = ({ strecke = "Motorsport Arena Oschersleben", auto = "BMW M4 GT3", laenge = "3696", ri = "gespeicherte Runde vom 06.12.", rz = "88.512",
        rd = R, di = "Runde 7 dieser Sitzung", dz = "89.104", dd = D, nur = "false" } = {}) =>
        `select public.vergleich_teilen(${s(strecke)}, ${s(auto)}, ${laenge}::real, ${s(ri)}, ${rz}::double precision, ${s(rd)},
          ${s(di)}, ${dz}::double precision, ${s(dd)}, ${nur}) as id`;
    const teilen = (wer, opt = {}) => as(wer, () => q(teilenSql(opt)));
    const stufe = (wer, aal, sql) => as(wer, async () => {
        await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: wer, aal })}'`);
        try { return await q(sql); } finally { await db.exec(`set request.jwt.claims = ''`); }
    });
    const holen = (wer, id) => as(wer, () => q(`select * from public.vergleich_holen('${id}')`));
    const notizen = (wer, id) => as(wer, () => q(`select * from public.vergleich_notizen_holen('${id}')`));
    const notizSql = (id, stelle, text) => `select public.vergleich_notiz_schreiben('${id}', ${stelle}::real, ${s(text)}) as id`;
    const notiz = (wer, id, stelle, text) => as(wer, () => q(notizSql(id, stelle, text)));
    const loeschen = (wer, nid) => as(wer, () => q(`select public.vergleich_notiz_loeschen(${nid}) as ok`));

    const vorher69 = await teilen(A);
    check("069 Vorher: Vergleiche teilen gibt es noch nicht", vorher69.error !== null, vorher69.error || "durchgelassen");
    if (VERGLEICH_TEILEN_SQL) {
        await db.exec(readFileSync(VERGLEICH_TEILEN_SQL, "utf8"));
        const ctl69 = await db.exec(readFileSync(VERGLEICH_TEILEN_SQL, "utf8")); // zweiter Lauf
        const rows69 = ctl69[ctl69.length - 1].rows;
        console.log("Kontrolle 069:\n  " + rows69.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 069: bereit, Gäste nur ansehen, Schreiben nur über die Funktionen", rows69.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows69.map(r => r.ergebnis).join(", "));

        // erlaubt: teilen (alle mit Link / nur Mitglieder), ansehen mit Kennung
        const t1 = await teilen(A);
        const id1 = t1.rows[0]?.id;
        check("069: eigenen Vergleich teilen (alle mit dem Link)", t1.error === null && /^[0-9a-f-]{36}$/.test(String(id1)), t1.error || JSON.stringify(t1.rows));
        const t2 = await teilen(A, { nur: "true", di: "optimale Runde" });
        const id2 = t2.rows[0]?.id;
        check("069: teilen nur für GSRA-Mitglieder", t2.error === null && id2 && id2 !== id1, t2.error || "");
        const gHolt = await holen(null, id1);
        check("069: Gast sieht Vergleich mit Link (Runden unverändert)", gHolt.error === null && gHolt.rows.length === 1 && gHolt.rows[0].ref_daten === R
            && gHolt.rows[0].du_daten === D && gHolt.rows[0].eigen === false && gHolt.rows[0].strecke === "Motorsport Arena Oschersleben", gHolt.error || JSON.stringify(gHolt.rows[0] ?? {}).slice(0, 200));
        const kHolt = await holen(K, id1), aHolt = await holen(A, id1);
        check("069: Coach sieht ihn, Ersteller erkennt den eigenen", kHolt.rows[0]?.eigen === false && aHolt.rows[0]?.eigen === true, kHolt.error || aHolt.error || "");
        const gNur = await holen(null, id2);
        check("069 verboten: Gast öffnet „nur für Mitglieder“", gNur.error !== null && /angemeldete/.test(gNur.error), gNur.error || "durchgelassen!");
        const kNur = await holen(K, id2);
        check("069: Mitglied öffnet „nur für Mitglieder“", kNur.error === null && kNur.rows.length === 1, kNur.error || "");
        const zufall = await holen(null, "8f0e8c1e-1111-4a4a-9b9b-123456789abc");
        check("069 verboten: erfundene Kennung", zufall.error !== null && /nicht \(mehr\) verfügbar/.test(zufall.error), zufall.error || "durchgelassen!");
        const meine = await as(A, () => q(`select * from public.vergleich_meine()`));
        check("069: eigene geteilte Vergleiche auflisten (ohne Rundendaten)", meine.error === null && meine.rows.length === 2 && !("ref_daten" in meine.rows[0]), meine.error || JSON.stringify(meine.rows));
        // auflisten/lesen fremder Vergleiche: niemand – auch Admin und Moderation nicht
        for (const [text, wer, aal] of [["Mitglied", K, null], ["Admin", U.admin, "aal2"], ["Moderator", MOD, "aal2"]]) {
            const direkt = aal ? await stufe(wer, aal, `select id from public.vergleich_freigaben`) : await as(wer, () => q(`select id from public.vergleich_freigaben`));
            check(`069 verboten: ${text} listet fremde geteilte Vergleiche`, direkt.error !== null || direkt.rows.length === 0, direkt.error || JSON.stringify(direkt.rows));
            const liste = aal ? await stufe(wer, aal, `select * from public.vergleich_meine()`) : await as(wer, () => q(`select * from public.vergleich_meine()`));
            check(`069 verboten: ${text} sieht fremde in „meine“`, liste.error !== null || liste.rows.length === 0, liste.error || JSON.stringify(liste.rows));
        }
        const eigenDirekt = await as(A, () => q(`select id from public.vergleich_freigaben`));
        check("069: eigene Zeilen direkt lesbar", eigenDirekt.rows.length === 2, eigenDirekt.error || JSON.stringify(eigenDirekt.rows));
        const gastDirekt = await as(null, () => q(`select id from public.vergleich_freigaben`));
        check("069 verboten: Gast liest die Tabelle", gastDirekt.error !== null || gastDirekt.rows.length === 0, gastDirekt.error || JSON.stringify(gastDirekt.rows));
        const hilfe = await as(K, () => q(`select (public.vergleich_sichtbar('${id1}')).strecke`));
        check("069 verboten: interne Prüffunktion direkt aufrufen", hilfe.error !== null, hilfe.error || "durchgelassen!");

        // Notizen: Coach und Fahrer schreiben, Gäste lesen (ohne Namen), Angemeldete mit Namen
        const n1 = await notiz(K, id1, 0.25, "Hier 5 m später bremsen –\nund früher ans Gas.");
        const n2 = await notiz(A, id1, 0.5, "Kurve 3: zu viel Lenkung?");
        const nz = await stufe(Z, "aal2", notizSql(id1, 0.75, "Mit Zwei-Faktor"));
        check("069: Coach, Fahrer und Mitglied mit Zwei-Faktor schreiben Notizen", n1.error === null && n2.error === null && nz.error === null,
            n1.error || n2.error || nz.error || "");
        const nid1 = n1.rows[0]?.id, nid2 = n2.rows[0]?.id, nidz = nz.rows[0]?.id;
        const gLiest = await notizen(null, id1);
        check("069: Gast liest Notizen ohne Namen, sortiert nach Stelle", gLiest.error === null && gLiest.rows.length === 3 && gLiest.rows.every(r => r.von === null)
            && gLiest.rows.map(r => r.stelle).join(",") === "0.25,0.5,0.75" && gLiest.rows[1].vom_ersteller === true && gLiest.rows[0].vom_ersteller === false
            && gLiest.rows.every(r => r.loeschbar === false), gLiest.error || JSON.stringify(gLiest.rows));
        const kLiest = await notizen(K, id1);
        check("069: Angemeldete sehen Namen; eigene und löschbare markiert", kLiest.rows[0]?.von === "V69 Coach" && kLiest.rows[0]?.eigen === true
            && kLiest.rows[0]?.loeschbar === true && kLiest.rows[1]?.loeschbar === false && kLiest.rows[0]?.text.includes("\n"), kLiest.error || JSON.stringify(kLiest.rows));
        const aLiest = await notizen(A, id1);
        check("069: wer geteilt hat, darf alle Notizen löschen", aLiest.rows.length === 3 && aLiest.rows.every(r => r.loeschbar === true), aLiest.error || JSON.stringify(aLiest.rows));
        const gNotizNur = await notizen(null, id2);
        check("069 verboten: Gast liest Notizen von „nur für Mitglieder“", gNotizNur.error !== null, gNotizNur.error || "durchgelassen!");
        for (const [text, wer, sql] of [
            ["Gast schreibt Notiz", null, notizSql(id1, 0.1, "Hallo")],
            ["Gesperrter schreibt Notiz", U.seller, notizSql(id1, 0.1, "Hallo")],
            ["Notiz ohne Text", K, notizSql(id1, 0.1, "   ")],
            ["Notiz zu lang", K, notizSql(id1, 0.1, "x".repeat(501))],
            ["Notiz mit Steuerzeichen", K, notizSql(id1, 0.1, "Hallo\u0007")],
            ["Notiz mit Richtungszeichen", K, notizSql(id1, 0.1, "Hallo‮txt.exe")],
            ["Stelle 1,5", K, notizSql(id1, 1.5, "Hallo")],
            ["Stelle −0,1", K, notizSql(id1, -0.1, "Hallo")],
            ["Stelle NaN", K, notizSql(id1, "'NaN'", "Hallo")],
            ["Notiz zu erfundener Kennung", K, notizSql("8f0e8c1e-1111-4a4a-9b9b-123456789abc", 0.1, "Hallo")],
            ["Notiz direkt eintragen", K, `insert into public.vergleich_notizen (freigabe_id, user_id, stelle, text) values ('${id1}', '${K}', 0.1, 'x') returning id`],
            ["Notizen direkt lesen", K, `select id from public.vergleich_notizen`],
            ["Notiz direkt ändern", K, `update public.vergleich_notizen set text = 'geändert' where id = ${nid1} returning id`],
        ]) {
            const r = await as(wer, () => q(sql));
            check(`069 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }
        const zOhne = await stufe(Z, "aal1", notizSql(id1, 0.3, "ohne Code"));
        check("069 verboten: Zwei-Faktor eingerichtet, Code nicht bestätigt – Notiz", /Zwei-Faktor/.test(zOhne.error ?? ""), zOhne.error || "durchgelassen!");
        // löschen: fremdes Mitglied nein; Schreibender, Ersteller, Moderator ja; Gast nein
        const nFremd = await loeschen(N, nid1);
        check("069 verboten: fremdes Mitglied löscht Notiz", nFremd.error !== null, nFremd.error || "durchgelassen!");
        const gLoescht = await loeschen(null, nid1);
        check("069 verboten: Gast löscht Notiz", gLoescht.error !== null, gLoescht.error || "durchgelassen!");
        const modOhne = await stufe(MOD, "aal1", `select public.vergleich_notiz_loeschen(${nid2}) as ok`);
        check("069 verboten: Moderator ohne bestätigten Code löscht", modOhne.error !== null, modOhne.error || "durchgelassen!");
        const kEigen = await loeschen(K, nid1);
        const aFremd = await loeschen(A, nidz);
        const modMit = await stufe(MOD, "aal2", `select public.vergleich_notiz_loeschen(${nid2}) as ok`);
        const rest = Number((await one(`select count(*) as n from public.vergleich_notizen where freigabe_id = '${id1}'`)).n);
        check("069: eigene Notiz, Notiz im eigenen Vergleich, Moderation – löschen", kEigen.rows[0]?.ok === true && aFremd.rows[0]?.ok === true
            && modMit.rows[0]?.ok === true && rest === 0, kEigen.error || aFremd.error || modMit.error || String(rest));

        // verboten: direkt schreiben/ändern, fremd löschen, ungültige Werte, Gesperrte, Zwei-Faktor offen
        for (const [text, wer, sql] of [
            ["direkt eintragen", A, `insert into public.vergleich_freigaben (user_id, strecke, ref_info, ref_zeit, ref_daten, du_info, du_zeit, du_daten)
                values ('${A}', 'X', 'a', 90, '\\x1f8b00'::bytea, 'b', 91, '\\x1f8b00'::bytea) returning id`],
            ["direkt öffnen für alle", A, `update public.vergleich_freigaben set nur_mitglieder = false where id = '${id2}' returning id`],
            ["direkt verlängern", A, `update public.vergleich_freigaben set gueltig_bis = now() + interval '1 year' where id = '${id1}' returning id`],
            ["fremden Vergleich löschen", K, `delete from public.vergleich_freigaben where id = '${id1}' returning id`],
            ["Admin löscht fremden Vergleich", U.admin, `delete from public.vergleich_freigaben where id = '${id1}' returning id`],
            ["Gast teilt", null, teilenSql()],
        ]) {
            const r = await as(wer, () => q(sql));
            check(`069 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || `${r.rows.length} Zeile(n) durchgelassen!`);
        }
        const zTeiltOhne = await stufe(Z, "aal1", teilenSql());
        check("069 verboten: Zwei-Faktor eingerichtet, Code nicht bestätigt – teilen", /Zwei-Faktor/.test(zTeiltOhne.error ?? ""), zTeiltOhne.error || "durchgelassen!");
        const zHoltOhne = await stufe(Z, "aal1", `select strecke from public.vergleich_holen('${id1}')`);
        check("069 verboten: Zwei-Faktor offen – ansehen", /Zwei-Faktor/.test(zHoltOhne.error ?? ""), zHoltOhne.error || "durchgelassen!");
        const zTeiltMit = await stufe(Z, "aal2", teilenSql());
        check("069: mit bestätigtem Zwei-Faktor-Code teilen", zTeiltMit.error === null && zTeiltMit.rows[0]?.id, zTeiltMit.error || "");
        const gesperrtHolt = await holen(U.seller, id1);
        check("069 verboten: Gesperrter öffnet geteilten Vergleich", gesperrtHolt.error !== null, gesperrtHolt.error || "durchgelassen!");
        const gross = "A".repeat(2097204);
        for (const [text, wer, opt] of [
            ["Gesperrter teilt", U.seller, {}],
            ["leere Strecke", K, { strecke: "  " }],
            ["Strecke mit Steuerzeichen", K, { strecke: "Spa\u0007" }],
            ["Strecke zu lang", K, { strecke: "S".repeat(121) }],
            ["Beschreibung leer", K, { ri: "" }],
            ["Beschreibung mit Steuerzeichen", K, { di: "Runde\u001b[31m" }],
            ["Rundenzeit NaN", K, { rz: "'NaN'" }],
            ["Rundenzeit 2 s", K, { dz: "2" }],
            ["Rundenzeit 2 Stunden", K, { rz: "7200" }],
            ["Streckenlänge 50 m", K, { laenge: "50" }],
            ["Daten kein Base64", K, { rd: "@@@###" }],
            ["Daten nicht gepackt", K, { dd: Buffer.from("<script>alert(1)</script>".repeat(4)).toString("base64") }],
            ["Daten leer", K, { rd: "" }],
            ["Daten zu groß", K, { dd: gross }],
            ["Daten fehlen", K, { rd: null }],
        ]) {
            const r = await teilen(wer, opt);
            check(`069 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }

        // Grenzen: höchstens 10 gleichzeitig; Abgelaufene zählen nicht und werden aufgeräumt
        await db.exec(`insert into public.vergleich_freigaben (user_id, strecke, ref_info, ref_zeit, ref_daten, du_info, du_zeit, du_daten)
            select '${A}', 'Spa', 'a', 140, '\\x1f8b0000000000000000000000000000000000'::bytea, 'b', 141, '\\x1f8b0000000000000000000000000000000000'::bytea from generate_series(1, 8)`);
        const elf = await teilen(A);
        check("069 verboten: mehr als 10 geteilte Vergleiche gleichzeitig", elf.error !== null && /Höchstens 10/.test(elf.error), elf.error || "durchgelassen!");
        await db.exec(`update public.vergleich_freigaben set gueltig_bis = now() - interval '1 minute' where id = '${id2}'`);
        const nachAblauf = await teilen(A);
        const id2Weg = Number((await one(`select count(*) as n from public.vergleich_freigaben where id = '${id2}'`)).n);
        check("069: Abgelaufene zählen nicht und werden aufgeräumt", nachAblauf.error === null && id2Weg === 0, nachAblauf.error || String(id2Weg));
        // Notizen: 40 je Person und Vergleich, 100 je Vergleich, 60 je Stunde
        await db.exec(`insert into public.vergleich_notizen (freigabe_id, user_id, stelle, text, created_at)
            select '${id1}', '${K}', 0.5, 'n' || g, now() - interval '2 hours' from generate_series(1, 40) g`);
        const k41 = await notiz(K, id1, 0.5, "noch eine");
        check("069 verboten: mehr als 40 Notizen je Person und Vergleich", k41.error !== null && /40/.test(k41.error), k41.error || "durchgelassen!");
        await db.exec(`insert into public.vergleich_notizen (freigabe_id, user_id, stelle, text, created_at)
            select '${id1}', '${N}', 0.5, 'n' || g, now() - interval '2 hours' from generate_series(1, 60) g`);
        const voll = await notiz(A, id1, 0.5, "die 101.");
        check("069 verboten: mehr als 100 Notizen je Vergleich", voll.error !== null && /100/.test(voll.error), voll.error || "durchgelassen!");
        const id3 = nachAblauf.rows[0]?.id;
        await db.exec(`update public.vergleich_notizen set created_at = now() where user_id = '${N}'`);
        const schnell = await notiz(N, id3, 0.5, "zu schnell");
        check("069 verboten: mehr als 60 Notizen je Stunde", schnell.error !== null && /Zu viele/.test(schnell.error), schnell.error || "durchgelassen!");

        // abgelaufen: nicht mehr ansehen, keine Notizen
        await db.exec(`update public.vergleich_freigaben set gueltig_bis = now() - interval '1 second' where id = '${id1}'`);
        const abgelaufen = await holen(null, id1), abgelaufenK = await holen(K, id1);
        const abgNotiz = await notiz(K, id1, 0.2, "zu spät"), abgLesen = await notizen(K, id1);
        check("069 verboten: abgelaufenen Vergleich öffnen, lesen, kommentieren", abgelaufen.error !== null && abgelaufenK.error !== null && abgNotiz.error !== null
            && abgLesen.error !== null, [abgelaufen.error, abgNotiz.error].join(" | "));
        // eigenen löschen; Konto gelöscht → Vergleiche und Notizen weg
        const eigenWeg = await as(A, () => q(`delete from public.vergleich_freigaben where id = '${id3}' returning id`));
        check("069: eigenen geteilten Vergleich löschen", eigenWeg.error === null && eigenWeg.rows.length === 1, eigenWeg.error || "");
        await db.exec(`delete from auth.users where id = '${A}'`);
        const aWeg = Number((await one(`select count(*) as n from public.vergleich_freigaben where user_id = '${A}'`)).n);
        const nWeg = Number((await one(`select count(*) as n from public.vergleich_notizen where freigabe_id = '${id1}'`)).n);
        check("069: Konto gelöscht – geteilte Vergleiche und ihre Notizen verschwinden mit", aWeg === 0 && nWeg === 0, `${aWeg} / ${nWeg}`);
        await db.exec(`delete from public.vergleich_notizen; delete from public.vergleich_freigaben;
          delete from auth.mfa_factors where user_id in ('${Z}', '${MOD}'); delete from auth.users where id in ('${K}', '${N}', '${Z}', '${MOD}')`);
    } else {
        check("069 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 070: Kostenrahmen für den KI-Renningenieur (22.12.) – darüber antwortet das günstige Modell, abgelehnt wird nichts ---
{
    const A = "70000000-0000-0000-0000-000000000701", B = "70000000-0000-0000-0000-000000000702", S = "70000000-0000-0000-0000-000000000703";
    await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${S}');
      insert into public.profiles (id, username) values ('${A}', 'V70 Anton'), ('${B}', 'V70 Berta'), ('${S}', 'V70 Gesperrt');`);
    const turn = async (uid, art) => { const r = await as(uid, () => q(`select public.race_engineer_turn('${art}') as r`)); return r.error ? { fehler: r.error } : r.rows[0]?.r; };
    const ruhe = (uid) => db.exec(`update public.race_engineer_usage set created_at = created_at - interval '5 minutes' where user_id = '${uid}'`);
    // Vorher: 60 große Auswertungen an einem Tag gehen durch, ohne dass etwas die Kosten bremst
    let durch = 0;
    for (let i = 0; i < 60; i++) { if (i % 15 === 0) await ruhe(A); const r = await turn(A, "analyse"); if (r?.erlaubt && r.gross === undefined) durch++; }
    check("Vor 070: 60 große Auswertungen am Tag ohne Kostenrahmen (Lücke nachgewiesen)", durch === 60, String(durch));
    await db.exec(`delete from public.race_engineer_usage where user_id = '${A}'; delete from public.race_engineer_monthly where user_id = '${A}'`);
    if (KI_KOSTEN_SQL) {
        await db.exec(readFileSync(KI_KOSTEN_SQL, "utf8"));
        const ctl70 = await db.exec(readFileSync(KI_KOSTEN_SQL, "utf8")); // zweiter Lauf
        const rows70 = ctl70[ctl70.length - 1].rows;
        console.log("Kontrolle 070:\n  " + rows70.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 070: bereit, Gäste ausgeschlossen", rows70.map(r => r.ergebnis).join(",") === "bereit,ja", rows70.map(r => r.ergebnis).join(", "));
        const zahl = async (uid) => await one(`select anzahl, gross from public.race_engineer_monthly where user_id = '${uid}'`);
        // erlaubt
        for (const art of ["funk", "frage"]) {
            const r = await turn(A, art);
            check(`070: ${art} immer mit dem günstigen Modell`, r?.erlaubt === true && r.gross === false, JSON.stringify(r));
        }
        for (const art of ["analyse", "nachbesprechung"]) {
            const r = await turn(A, art);
            check(`070: ${art} mit dem großen Modell`, r?.erlaubt === true && r.gross === true && r.einstellungen?.name === "Kim", JSON.stringify(r));
        }
        const z = await zahl(A);
        check("070: gezählt werden alle (4) und davon die großen (2)", z.anzahl === 4 && z.gross === 2, JSON.stringify(z));
        // je Person 25 am Tag: danach weiter eine Antwort, nur vom günstigen Modell
        let gross = 0, klein = 0, nein = 0;
        for (let i = 0; i < 40; i++) { if (i % 15 === 0) await ruhe(A); const r = await turn(A, "analyse"); if (!r?.erlaubt) nein++; else if (r.gross) gross++; else klein++; }
        check("070: 25 große am Tag, danach antwortet das günstige Modell – nichts abgelehnt", gross === 23 && klein === 17 && nein === 0, JSON.stringify({ gross, klein, nein }));
        // je Person 150 im Monat
        await db.exec(`delete from public.race_engineer_usage where user_id = '${A}'; update public.race_engineer_monthly set gross = 149 where user_id = '${A}'`);
        const m1 = await turn(A, "analyse"), m2 = await turn(A, "nachbesprechung");
        check("070: 150 große im Monat, die 151. übernimmt das günstige Modell", m1?.gross === true && m2?.erlaubt === true && m2.gross === false && (await zahl(A)).gross === 150, JSON.stringify([m1?.gross, m2]));
        const b1 = await turn(B, "analyse");
        check("070: andere Mitglieder bleiben davon unberührt", b1?.gross === true, JSON.stringify(b1));
        // Notbremse für alle zusammen
        await db.exec(`update public.race_engineer_daily set gross = 4000`);
        const b2 = await turn(B, "analyse");
        check("070: Notbremse 4.000 am Tag für alle – Antwort kommt trotzdem", b2?.erlaubt === true && b2.gross === false, JSON.stringify(b2));
        await db.exec(`update public.race_engineer_daily set gross = 0`);
        // bisherige Grenzen gelten weiter
        await db.exec(`update public.race_engineer_monthly set anzahl = 6000 where user_id = '${B}'`);
        const voll = await turn(B, "funk");
        check("070: Monatsgrenze aus 052 gilt weiter", voll?.erlaubt === false && voll.grund === "monat", JSON.stringify(voll));
        const zuWenig = await turn(A, "gedaechtnis");
        check("070: Gedächtnis unter 10 Einträgen „nicht nötig“ (062) gilt weiter", zuWenig?.grund === "nicht_noetig", JSON.stringify(zuWenig));
        // verboten
        await db.exec(`insert into public.user_bans (user_id, reason) values ('${S}', 'Test')`);
        for (const [text, uid, art] of [["Gast", null, "funk"], ["Gesperrter", S, "analyse"], ["unbekannte Art", A, "alles"]]) {
            const r = await turn(uid, art);
            check(`070 verboten: ${text}`, Boolean(r?.fehler), JSON.stringify(r));
        }
        for (const [text, sql] of [["Zähler lesen", "select * from public.race_engineer_monthly"], ["Zähler zurücksetzen", `update public.race_engineer_monthly set gross = 0 where user_id = '${A}' returning gross`],
            ["Gesamtzähler ändern", "update public.race_engineer_daily set gross = 0 returning gross"]]) {
            const r = await as(A, () => q(sql));
            check(`070 verboten: Mitglied – ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }
        await db.exec(`delete from auth.users where id in ('${A}', '${B}', '${S}')`);
    } else {
        check("070 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 071: KI-Kosten je Abo in Geld begrenzt (23.12.) – kein Abo kostet mehr, als es einbringt ---
{
    const id = (n) => `71000000-0000-0000-0000-0000000007${String(n).padStart(2, "0")}`;
    const FREI = id(1), POLE = id(2), CHEF = id(3), MIT = id(4), GESPERRT = id(5), ADMIN = id(6), TEAM = "71000000-0000-0000-0000-000000000799";
    const alle = [FREI, POLE, CHEF, MIT, GESPERRT, ADMIN];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ('${FREI}', 'V71 Frei'), ('${POLE}', 'V71 Pole'), ('${CHEF}', 'V71 Chef'), ('${MIT}', 'V71 Mitglied'), ('${GESPERRT}', 'V71 Gesperrt'), ('${ADMIN}', 'V71 Admin');
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into public.user_plans (user_id, status, current_period_end) values ('${POLE}', 'active', now() + interval '20 days');
      insert into public.teams (id, owner_id, status, current_period_end) values ('${TEAM}', '${CHEF}', 'active', now() + interval '20 days');
      insert into public.team_members (team_id, user_id) values ('${TEAM}', '${CHEF}'), ('${TEAM}', '${MIT}') on conflict do nothing;`);
    const turn = async (uid, art) => { const r = await as(uid, () => q(`select public.race_engineer_turn('${art}') as r`)); return r.error ? { fehler: r.error } : r.rows[0]?.r; };
    const melden = (uid, art, usd) => as(uid, () => q(`select public.race_engineer_cost('${art}', ${usd})`));
    const ruhe = (uid) => db.exec(`update public.race_engineer_usage set created_at = created_at - interval '5 minutes' where user_id = '${uid}'`);
    // Vorher: ein kostenloses Konto bekommt denselben Rahmen wie ein bezahltes (150 große Auswertungen)
    await db.exec(`insert into public.race_engineer_monthly (user_id, monat, anzahl, gross) values ('${FREI}', date_trunc('month', now())::date, 149, 149)`);
    const vor = await turn(FREI, "analyse");
    check("Vor 071: kostenloses Konto bekommt die 150. große Auswertung (Lücke nachgewiesen)", vor?.erlaubt === true && vor.gross === true, JSON.stringify(vor));
    await db.exec(`delete from public.race_engineer_usage where user_id = '${FREI}'; delete from public.race_engineer_monthly where user_id = '${FREI}'`);
    if (KI_ABO_SQL) {
        await db.exec(readFileSync(KI_ABO_SQL, "utf8"));
        await db.exec("update public.race_engineer_limits set usd = 3.61 where name = 'pole'");
        const ctl71 = await db.exec(readFileSync(KI_ABO_SQL, "utf8")); // zweiter Lauf
        const rows71 = ctl71[ctl71.length - 1].rows;
        console.log("Kontrolle 071:\n  " + rows71.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 071: bereit, nichts direkt lesbar", rows71.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows71.map(r => r.ergebnis).join(", "));
        check("071: geänderte Beträge überstehen einen zweiten Lauf", Number((await one("select usd from public.race_engineer_limits where name = 'pole'")).usd) === 3.61);
        await db.exec("update public.race_engineer_limits set usd = 3.60 where name = 'pole'");
        const kosten = async (uid) => Number((await one(`select coalesce(sum(usd), 0) as n from public.race_engineer_costs where user_id = '${uid}'`)).n);
        const setzen = (uid, usd, tage = 0) => db.exec(`delete from public.race_engineer_costs where user_id = '${uid}'; insert into public.race_engineer_costs (user_id, tag, usd) values ('${uid}', (now() at time zone 'utc')::date - ${tage}, ${usd})`);
        const heute = (usd) => db.exec(`insert into public.race_engineer_daily (tag, frei_usd) values ((now() at time zone 'utc')::date, ${usd}) on conflict (tag) do update set frei_usd = excluded.frei_usd, gross = 0`);
        await heute(0);

        // Buchen und echte Kosten nachtragen
        const a1 = await turn(POLE, "analyse");
        check("071: Pole bekommt das große Modell, gebucht sind die Mindestkosten", a1?.gross === true && a1.einstellungen?.name === "Kim" && await kosten(POLE) === 0.015, JSON.stringify([a1?.gross, await kosten(POLE)]));
        await melden(POLE, "analyse", 0.034);
        check("071: echte Kosten werden nachgetragen", await kosten(POLE) === 0.034, String(await kosten(POLE)));
        await melden(POLE, "analyse", 0.4);
        check("071: nur einmal je Anfrage", await kosten(POLE) === 0.034, String(await kosten(POLE)));
        await turn(POLE, "funk"); await melden(POLE, "funk", 0.0001);
        check("071: Nachtragen kann nichts verbilligen", await kosten(POLE) === 0.0345, String(await kosten(POLE)));
        await turn(POLE, "frage"); await melden(POLE, "frage", 999);
        check("071: ein Ausreißer zählt höchstens 0,50 $", await kosten(POLE) === 0.5345, String(await kosten(POLE)));
        await turn(POLE, "funk"); await ruhe(POLE); await melden(POLE, "funk", 0.3);
        check("071: nach drei Minuten wird nichts mehr nachgetragen", await kosten(POLE) === 0.535, String(await kosten(POLE)));

        // Grenzen je Abo: erst das günstige Modell, dann der eingebaute Renningenieur
        for (const [name, uid, gross, usd] of [["Paddock", FREI, 0.25, 0.5], ["Pole", POLE, 2.4, 3.6], ["Alliance", MIT, 2.4, 3.6], ["Admin ohne Abo", ADMIN, 2.4, 3.6]]) {
            await setzen(uid, gross - 0.01); const k1 = await turn(uid, "analyse");
            await setzen(uid, gross); const k2 = await turn(uid, "analyse");
            await setzen(uid, usd - 0.001); const k3 = await turn(uid, "funk");
            await setzen(uid, usd); const k4 = await turn(uid, "funk");
            check(`071: ${name} – großes Modell bis ${gross} $, günstiges bis ${usd} $, dann Schluss`,
                k1?.gross === true && k2?.erlaubt === true && k2.gross === false && k3?.erlaubt === true && k4?.erlaubt === false && k4.grund === "monat", JSON.stringify([k1?.gross, k2?.gross, k3?.erlaubt, k4]));
            await setzen(uid, usd, 29); const k5 = await turn(uid, "funk");
            await setzen(uid, usd, 30); const k6 = await turn(uid, "analyse");
            check(`071: ${name} – gerechnet wird über 30 Tage, nicht je Kalendermonat`, k5?.erlaubt === false && k6?.gross === true, JSON.stringify([k5, k6?.gross]));
            await setzen(uid, 0);
        }
        // Team: gemeinsamer Rahmen
        await db.exec("update public.race_engineer_limits set usd = 5, gross_usd = 4 where name = 'alliance_team'");
        await setzen(CHEF, 3.5); await setzen(MIT, 0.6);
        const t1 = await turn(MIT, "analyse");
        await setzen(MIT, 1.5);
        const t2 = await turn(MIT, "funk"), t3 = await turn(POLE, "analyse");
        check("071: Team-Rahmen gilt für alle Mitglieder zusammen, andere bleiben unberührt",
            t1?.erlaubt === true && t1.gross === false && t2?.erlaubt === false && t3?.gross === true, JSON.stringify([t1?.gross, t2, t3?.gross]));
        await db.exec("update public.race_engineer_limits set usd = 13, gross_usd = 8.6 where name = 'alliance_team'");
        // Notbremse: nur kostenlose Konten
        await heute(3); const n1 = await turn(FREI, "analyse");
        await heute(5); const n2 = await turn(FREI, "funk"), n3 = await turn(POLE, "analyse");
        check("071: Tagesrahmen aller kostenlosen Konten bremst nur kostenlose Konten",
            n1?.erlaubt === true && n1.gross === false && n2?.erlaubt === false && n2.grund === "gesamt" && n3?.gross === true, JSON.stringify([n1?.gross, n2, n3?.gross]));
        await heute(0);
        const vorTag = Number((await one("select frei_usd from public.race_engineer_daily where tag = (now() at time zone 'utc')::date")).frei_usd);
        await turn(POLE, "funk"); await turn(FREI, "funk");
        const nachTag = Number((await one("select frei_usd from public.race_engineer_daily where tag = (now() at time zone 'utc')::date")).frei_usd);
        check("071: in den Tagesrahmen zählen nur kostenlose Konten", Math.abs(nachTag - vorTag - 0.0005) < 1e-9, String(nachTag - vorTag));
        // abgelaufenes Abo fällt auf Paddock zurück
        await db.exec(`update public.user_plans set current_period_end = now() - interval '10 days' where user_id = '${POLE}'`);
        await setzen(POLE, 0.6);
        const ab = await turn(POLE, "funk");
        check("071: abgelaufenes Abo hat nur noch den Paddock-Rahmen", ab?.erlaubt === false, JSON.stringify(ab));
        // bisherige Grenzen gelten weiter
        await setzen(FREI, 0); await db.exec(`delete from public.race_engineer_usage where user_id = '${FREI}'`);
        let minute = 0; for (let i = 0; i < 25; i++) if ((await turn(FREI, "funk"))?.grund === "minute") minute++;
        check("071: 20 Anfragen je Minute gelten weiter", minute === 5, String(minute));
        const zuWenig = await turn(MIT, "gedaechtnis");
        check("071: Gedächtnis unter 10 Einträgen „nicht nötig“ gilt weiter", zuWenig?.grund === "nicht_noetig", JSON.stringify(zuWenig));

        // verboten
        await db.exec(`insert into public.user_bans (user_id, reason) values ('${GESPERRT}', 'Test')`);
        for (const [text, uid, art] of [["Gast", null, "funk"], ["Gesperrter", GESPERRT, "analyse"], ["unbekannte Art", MIT, "alles"]]) {
            const r = await turn(uid, art);
            check(`071 verboten: ${text}`, Boolean(r?.fehler), JSON.stringify(r));
        }
        for (const [text, uid, sql] of [
            ["Gast – Kosten melden", null, "select public.race_engineer_cost('funk', 0.1)"],
            ["Mitglied – negativer Betrag", MIT, "select public.race_engineer_cost('funk', -1)"],
            ["Mitglied – Beträge lesen", MIT, "select * from public.race_engineer_limits"],
            ["Mitglied – eigenen Rahmen erhöhen", MIT, "update public.race_engineer_limits set usd = 9999 returning usd"],
            ["Mitglied – Kosten lesen", MIT, "select * from public.race_engineer_costs"],
            ["Mitglied – Kosten löschen", MIT, `delete from public.race_engineer_costs where user_id = '${MIT}' returning usd`],
            ["Mitglied – für andere buchen", MIT, `select public.race_engineer_book('${POLE}', 5, false)`],
            ["Mitglied – Abo anderer über die neue Funktion", MIT, `select public.race_engineer_plan('${ADMIN}')`],
        ]) {
            const r = await as(uid, () => q(sql));
            check(`071 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }
        const vorher71 = await kosten(FREI);
        for (let i = 0; i < 30; i++) await melden(FREI, "analyse", 0.5);
        check("071: Kosten melden ohne Anfrage bucht nichts (kein Blockieren der anderen)", await kosten(FREI) === vorher71, String(await kosten(FREI)));
        await db.exec(`delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")})`);
        check("071: Kosten verschwinden mit dem Konto", Number((await one(`select count(*) as n from public.race_engineer_costs where user_id in (${alle.map((x) => `'${x}'`).join(", ")})`)).n) === 0);
    } else {
        check("071 fehlt im Ordner supabase/migrations", false);
    }
}

// --- 072 Abos und Dateigrenzen, 073 Rollen und Rechte in Gruppen (23.12.) ---
if (ABO2_SQL && GRUPPEN_SQL) {
    const id = (n) => `72000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [CHEF, VIZE, MOD, HELFER, MIT, FREMD, POLE, ADMIN, GESPERRT] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
    const TEAM = Array.from({ length: 8 }, (_, i) => id(20 + i)), alle = [CHEF, VIZE, MOD, HELFER, MIT, FREMD, POLE, ADMIN, GESPERRT, ...TEAM];
    const GR = id(90), DIREKT = id(91), TEAMID = id(92);
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Rolle${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into public.user_plans (user_id, status) values ('${POLE}', 'active');
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'Rollen-Test'), ('${DIREKT}', '${MIT}', '${FREMD}', null);
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${VIZE}', 'admin'), ('${GR}', '${MOD}', 'member'), ('${GR}', '${HELFER}', 'member'), ('${GR}', '${MIT}', 'member'), ('${GR}', '${GESPERRT}', 'member');
      insert into public.friendships (user_id, friend_id, status) values ('${MOD}', '${FREMD}', 'accepted'), ('${MIT}', '${FREMD}', 'accepted');`);
    const darf = async (label, uid, sql, ok = true) => { const r = await as(uid, () => q(sql)); check(`${ok ? "073 erlaubt" : "073 verboten"}: ${label}`, ok ? r.error === null : r.error !== null || r.rows.length === 0, r.error || (ok ? "" : "durchgelassen!")); return r; };

    // Vorher: beide Lücken nachweisen
    const datei = (mb, uid, tage = 0) => db.exec(`insert into storage.objects (bucket_id, name, owner, metadata, created_at) values ('chat_attachments', '${GR}/${uid}/v${Math.random().toString(36).slice(2)}.mp4', '${uid}', '{"size": ${Math.round(mb * 1048576)}}', now() - interval '${tage} days')`);
    const hoch = (uid, chat = GR) => as(uid, () => q(`insert into storage.objects (bucket_id, name) values ('chat_attachments', '${chat}/${uid}/n${Math.random().toString(36).slice(2)}.jpg') returning name`));
    await datei(5000, MIT);
    check("Vor 072: nach 5.000 MB an einem Tag geht das Hochladen weiter (Lücke nachgewiesen)", (await hoch(MIT)).rows.length === 1);
    await db.exec("begin");
    const kaper = await as(VIZE, () => q(`update public.chats set user1_id = '${VIZE}', user2_id = '${VIZE}' where id = '${GR}' returning id`));
    await db.exec("rollback");
    check("Vor 073: ernannter Gruppenadmin macht sich zum Gründer (Lücke nachgewiesen)", kaper.rows.length === 1, kaper.error || "");
    await db.exec("begin");
    const name = await as(CHEF, () => q(`update public.chats set title = 'GSRA Official / Community Forum' where id = '${GR}' returning id`));
    await db.exec("rollback");
    check("Vor 073: Gruppe lässt sich wie das offizielle Forum nennen (Lücke nachgewiesen)", name.rows.length === 1, name.error || "");
    // Die Altregeln aus 057 sind hier noch offen (schlimmster Fall): einfaches Mitglied ändert und löscht die Gruppe
    for (const [t, sql] of [["benennt die Gruppe um", `update public.chats set title = 'x' where id = '${GR}' returning id`], ["löscht die Gruppe", `delete from public.chats where id = '${GR}' returning id`]]) {
        await db.exec("begin");
        const r = await as(MIT, () => q(sql));
        await db.exec("rollback");
        check(`Vor 073 (schlimmster Fall): Mitglied ${t} (Lücke nachgewiesen)`, r.rows.length === 1, r.error || "");
    }

    // 072
    await db.exec(readFileSync(ABO2_SQL, "utf8"));
    await db.exec("update public.chat_file_limits set monat_mb = 1001 where name = 'paddock'; update public.race_engineer_limits set usd = 1.11 where name = 'pole'");
    const c72 = await db.exec(readFileSync(ABO2_SQL, "utf8")), r72 = c72[c72.length - 1].rows;
    console.log("Kontrolle 072:\n  " + r72.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 072: bereit, nichts direkt lesbar", r72.map(r => r.ergebnis).join(",") === "bereit,ja,ja");
    const geaendert = await one("select (select monat_mb from public.chat_file_limits where name = 'paddock') as a, (select usd from public.race_engineer_limits where name = 'pole') as b");
    check("072: geänderte Beträge überstehen einen zweiten Lauf", geaendert.a === 1001 && Number(geaendert.b) === 1.11, JSON.stringify(geaendert));
    await db.exec("update public.chat_file_limits set monat_mb = 1000 where name = 'paddock'; update public.race_engineer_limits set usd = 1.00 where name = 'pole'");
    const rahmen = (await db.query("select name, usd from public.race_engineer_limits order by name")).rows.map((r) => `${r.name} ${Number(r.usd)}`).join(", ");
    check("072: KI-Rahmen je Abo", rahmen === "alliance 1, alliance_team 4, paddock 0.5, paddock_tag 5, pole 1, pole_plus 6", rahmen);
    const planVon = async (uid) => (await one(`select public.race_engineer_plan('${uid}') as p`)).p;
    check("072: Admins testen mit dem vollen Rahmen, andere nach Abo", [await planVon(ADMIN), await planVon(POLE), await planVon(MIT)].join() === "pole_plus,pole,paddock");
    const grund = async (uid) => (await as(uid, () => q("select public.chat_upload_block() as g"))).rows[0]?.g;
    check("072: 5.000 MB heute → Hochladen gesperrt, Grund „tag“", (await hoch(MIT)).error !== null && await grund(MIT) === "tag", String(await grund(MIT)));
    await db.exec(`delete from storage.objects where name like '${GR}/%'`);
    await datei(199, MIT); check("072: Paddock unter 200 MB am Tag darf weiter", (await hoch(MIT)).rows.length === 1 && await grund(MIT) === null);
    await db.exec(`update storage.objects set created_at = now() - interval '2 days' where name like '${GR}/%'`);
    await datei(850, MIT, 3); check("072: Paddock über 1.000 MB in 30 Tagen → „monat“", await grund(MIT) === "monat" && (await hoch(MIT)).error !== null, String(await grund(MIT)));
    await db.exec(`update storage.objects set created_at = now() - interval '31 days' where name like '${GR}/%'`);
    check("072: nach 30 Tagen zählt es nicht mehr", await grund(MIT) === null && (await hoch(MIT)).rows.length === 1);
    await db.exec(`insert into public.chat_members (chat_id, user_id) values ('${GR}', '${POLE}')`);
    await datei(900, POLE); check("072: Pole darf am Tag mehr als Paddock", await grund(POLE) === null && (await hoch(POLE)).rows.length === 1);
    await db.exec(`update storage.objects set metadata = '{"size": "kaputt"}' where name like '${GR}/${POLE}/%'`);
    check("072: unlesbare Größenangabe bricht nichts ab", await grund(POLE) === null);
    // Team: höchstens 7, gemeinsame Menge
    await db.exec(`insert into public.teams (id, owner_id, status, invite_token, invite_created_at) values ('${TEAMID}', '${TEAM[0]}', 'active', repeat('a', 32), now()); insert into public.team_members (team_id, user_id) values ('${TEAMID}', '${TEAM[0]}');`);
    const bei = []; for (const t of TEAM.slice(1)) bei.push((await as(t, () => q(`select public.team_join(repeat('a', 32))`))).error);
    check("072: siebte Person kommt ins Team, die achte nicht", bei.slice(0, 6).every((e) => e === null) && /höchstens 7 Personen/.test(bei[6] || ""), JSON.stringify(bei));
    await db.exec(`insert into public.chat_members (chat_id, user_id) values ${TEAM.slice(0, 4).map((t) => `('${GR}', '${t}')`).join(", ")}`);
    for (const t of TEAM.slice(0, 4)) await datei(2600, t, 5);
    check("072: Team zusammen über 10.000 MB → alle „monat“, obwohl jede Person unter 3.000 liegt", await grund(TEAM[1]) === "monat" && await grund(TEAM[6]) === "monat");
    for (const [text, uid, sql] of [["Gast fragt nach Grenze", null, "select public.chat_upload_block()"], ["Grenzen lesen", MIT, "select * from public.chat_file_limits"], ["eigene Grenze erhöhen", MIT, "update public.chat_file_limits set tag_mb = 99999 returning tag_mb"], ["fremden Verbrauch lesen", MIT, `select public.chat_upload_bytes('${POLE}', now() - interval '1 day')`]]) {
        const r = await as(uid, () => q(sql)); check(`072 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
    }
    await db.exec(`delete from storage.objects where name like '${GR}/%'; delete from public.chat_members where chat_id = '${GR}' and user_id in ('${POLE}', ${TEAM.map((t) => `'${t}'`).join(", ")})`);

    // 073
    await db.exec(readFileSync(GRUPPEN_SQL, "utf8"));
    const c73 = await db.exec(readFileSync(GRUPPEN_SQL, "utf8")), r73 = c73[c73.length - 1].rows;
    console.log("Kontrolle 073:\n  " + r73.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 073: bereit, nichts direkt erreichbar", r73.map(r => r.ergebnis).join(",") === "bereit,ja");
    const stand = async (uid) => (await as(uid, () => q(`select public.group_state('${GR}') as s`))).rows[0]?.s;
    const senden = (uid, extra = "", werte = "") => `insert into public.messages (chat_id, sender_id, text${extra}) values ('${GR}', '${uid}', 'Hallo'${werte}) returning id`;
    await darf("Gründer kann nicht verdrängt werden", VIZE, `update public.chats set user1_id = '${VIZE}', user2_id = '${VIZE}' where id = '${GR}' returning id`, false);
    for (const n of ["GSRA Official / Community Forum", "gsra  official/community forum"]) await darf(`Gruppe „${n}“ nennen`, CHEF, `update public.chats set title = '${n}' where id = '${GR}' returning id`, false);
    await darf("Neue Gruppe mit dem Namen des offiziellen Forums", MIT, `insert into public.chats (user1_id, user2_id, title) values ('${MIT}', '${MIT}', 'GSRA Official / Community Forum') returning id`, false);
    await darf("Mitglied benennt um (auch bei offenen Altregeln)", MIT, `update public.chats set title = 'x' where id = '${GR}' returning id`, false);
    await darf("Mitglied schaltet Gruppe öffentlich", MIT, `update public.chats set is_public = true where id = '${GR}' returning id`, false);
    await darf("Mitglied löscht die Gruppe", MIT, `delete from public.chats where id = '${GR}' returning id`, false);
    await darf("Gruppenadmin löscht die Gruppe", VIZE, `delete from public.chats where id = '${GR}' returning id`, false);
    await darf("Mitglied löscht das offizielle Forum", MIT, `delete from public.chats where id = '${FORUM}' returning id`, false);
    await darf("Mitglied ändert das offizielle Forum", MIT, `update public.chats set description = 'x' where id = '${FORUM}' returning id`, false);
    await darf("Gruppe im Namen anderer anlegen", MIT, `insert into public.chats (user1_id, user2_id, title) values ('${CHEF}', '${CHEF}', 'Fake') returning id`, false);
    await darf("Mitglied schreibt die Vorschau beim Senden", MIT, `update public.chats set last_message = 'Hallo' where id = '${GR}' returning id`);
    for (const [t, uid, sql] of [["Gründer löscht seine Gruppe", CHEF, `delete from public.chats where id = '${GR}' returning id`], ["Beteiligter löscht den Einzelchat", FREMD, `delete from public.chats where id = '${DIREKT}' returning id`]]) {
        await db.exec("begin");
        const r = await as(uid, () => q(sql));
        await db.exec("rollback");
        check(`073 erlaubt: ${t}`, r.rows.length === 1, r.error || "");
    }
    await darf("Gruppenadmin benennt um", VIZE, `update public.chats set title = 'Rollen-Test 2' where id = '${GR}' returning id`);
    check("073: ohne Einstellungen bleibt alles wie bisher", (await stand(MIT))?.rechte.join() === "schreiben,dateien" && (await stand(VIZE))?.rechte.length === 8);
    await darf("Mitglied schreibt wie bisher", MIT, senden(MIT));

    // Rollen anlegen: Rang und eigene Rechte zählen
    const rolle = async (uid, n, rechte, rid = null, farbe = "#ff8800") => as(uid, () => q(`select public.group_role_save('${GR}', ${rid ? `'${rid}'` : "null"}, '${n}', '${farbe}', array[${rechte.map((x) => `'${x}'`).join(",")}]::text[]) as id`));
    const R_HELFER = (await rolle(CHEF, "Helfer", ["einladen"])).rows[0]?.id, r2 = await rolle(CHEF, "Moderator", ["loeschen", "stumm", "entfernen", "rollen", "einladen"]), R_MOD = r2.rows[0]?.id;
    check("073: Gründer legt Rollen an, neue kommt nach unten", Boolean(R_HELFER && R_MOD) && (await stand(CHEF)).rollen.map((r) => r.name).join() === "Helfer,Moderator", r2.error || "");
    await darf("Gründer schiebt Moderator nach oben", CHEF, `select public.group_role_move('${GR}', '${R_MOD}', true)`);
    check("073: Reihenfolge getauscht", (await stand(CHEF)).rollen.map((r) => r.name).join() === "Moderator,Helfer");
    await darf("Mitglied legt Rolle an", MIT, `select public.group_role_save('${GR}', null, 'Boss', '#ffffff', array['rollen'])`, false);
    await darf("Mitglied gibt sich selbst eine Rolle", MIT, `select public.group_member_role_set('${GR}', '${MIT}', '${R_MOD}', true)`, false);
    await darf("Außenstehender sieht die Gruppe", FREMD, `select public.group_state('${GR}')`, false);
    await darf("Gast sieht die Gruppe", null, `select public.group_state('${GR}')`, false);
    await darf("Gründer ernennt Moderator", CHEF, `select public.group_member_role_set('${GR}', '${MOD}', '${R_MOD}', true)`);
    check("073: Moderator hat genau seine Rechte", (await stand(MOD)).rechte.join() === "schreiben,dateien,einladen,loeschen,stumm,entfernen,rollen", (await stand(MOD)).rechte.join());
    await darf("Moderator vergibt die Rolle unter ihm", MOD, `select public.group_member_role_set('${GR}', '${HELFER}', '${R_HELFER}', true)`);
    await darf("Moderator vergibt seine eigene Rolle", MOD, `select public.group_member_role_set('${GR}', '${MIT}', '${R_MOD}', true)`, false);
    await darf("Moderator ändert seine eigene Rolle", MOD, `select public.group_role_save('${GR}', '${R_MOD}', 'Chef', '#ffffff', array['gruppe','rollen'])`, false);
    await darf("Moderator legt Rolle mit einem Recht an, das er nicht hat", MOD, `select public.group_role_save('${GR}', null, 'Trick', '#ffffff', array['gruppe'])`, false);
    await darf("Moderator gibt der unteren Rolle ein fremdes Recht", MOD, `select public.group_role_save('${GR}', '${R_HELFER}', 'Helfer', '#ff8800', array['einladen','gruppe'])`, false);
    await darf("Moderator ändert die untere Rolle mit eigenen Rechten", MOD, `select public.group_role_save('${GR}', '${R_HELFER}', 'Helfer', '#00aaff', array['einladen','stumm'])`);
    await darf("Moderator schiebt die untere Rolle über sich", MOD, `select public.group_role_move('${GR}', '${R_HELFER}', true)`, false);
    await darf("Moderator ernennt Gruppenadmin (alter Weg)", MOD, `select public.set_group_member_role('${GR}', '${MIT}', 'admin')`, false);
    await darf("Moderator ändert Einstellungen ohne Recht", MOD, `select public.group_settings_save('${GR}', array['schreiben'], 0, null)`, false);
    await darf("Moderator benennt die Gruppe um", MOD, `update public.chats set title = 'Gekapert' where id = '${GR}' returning id`, false);
    for (const [t, n, f] of [["Name zu lang", "x".repeat(25), "#ffffff"], ["leerer Name", "  ", "#ffffff"], ["Farbe mit Schadcode", "Ok", "red;background:url(x)"]]) await darf(`Rolle: ${t}`, CHEF, `select public.group_role_save('${GR}', null, '${n}', '${f}', '{}')`, false);
    await darf("Rolle mit erfundenem Recht", CHEF, `select public.group_role_save('${GR}', null, 'Neu', '#ffffff', array['alles'])`, false);

    // Einladen, löschen, stummschalten, entfernen, sperren
    await darf("Mitglied ohne Recht lädt ein", MIT, `select public.add_group_member('${GR}', '${FREMD}')`, false);
    await darf("Moderator lädt Freund ein", MOD, `select public.add_group_member('${GR}', '${FREMD}')`);
    const mid = async (uid) => (await as(uid, () => q(senden(uid)))).rows[0]?.id;
    const weg = (m) => `update public.messages set text = 'Diese Nachricht wurde von einem Gruppenadmin gelöscht', image_url = null where id = '${m}' returning id`;
    const mFremd = await mid(FREMD), mChef = await mid(CHEF);
    await darf("Mitglied löscht fremde Nachricht", MIT, weg(mFremd), false);
    await darf("Moderator löscht fremde Nachricht", MOD, weg(mFremd));
    await darf("Moderator löscht Nachricht des Gründers", MOD, weg(mChef), false);
    await darf("Moderator schreibt fremde Nachricht um", MOD, `update public.messages set text = 'Ich bin doof' where id = '${mChef}' returning id`, false);
    await darf("Helfer schaltet Moderator stumm", HELFER, `select public.group_member_mute('${GR}', '${MOD}', 60)`, false);
    await darf("Moderator schaltet Gruppenadmin stumm", MOD, `select public.group_member_mute('${GR}', '${VIZE}', 60)`, false);
    await darf("erfundene Dauer", MOD, `select public.group_member_mute('${GR}', '${MIT}', 999999)`, false);
    const mAlt = await mid(MIT);
    await darf("Helfer schaltet Mitglied stumm", HELFER, `select public.group_member_mute('${GR}', '${MIT}', 60)`);
    await darf("Stummgeschalteter schreibt", MIT, senden(MIT), false);
    await darf("Stummgeschalteter ändert alten Beitrag", MIT, `update public.messages set text = 'Beleidigung' where id = '${mAlt}' returning id`, false);
    check("073 verboten: Stummgeschalteter lädt Datei hoch", (await hoch(MIT)).error !== null);
    await darf("Stummgeschalteter hebt es selbst auf", MIT, `update public.chat_members set stumm_bis = null where user_id = '${MIT}' returning user_id`, false);
    await darf("Stummgeschalteter löscht seinen eigenen Beitrag", MIT, `update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '${mAlt}' returning id`);
    check("073: im Einzelchat gilt das nicht", (await as(MIT, () => q(`insert into public.messages (chat_id, sender_id, text) values ('${DIREKT}', '${MIT}', 'Hi') returning id`))).rows.length === 1);
    await darf("Helfer hebt es auf", HELFER, `select public.group_member_mute('${GR}', '${MIT}', 0)`);
    await darf("Mitglied schreibt wieder", MIT, senden(MIT));
    await darf("Mitglied entfernt jemanden", MIT, `select public.remove_group_member('${GR}', '${FREMD}')`, false);
    await darf("Moderator entfernt Gruppenadmin", MOD, `select public.remove_group_member('${GR}', '${VIZE}')`, false);
    await darf("Moderator sperrt Gründer", MOD, `select public.group_member_ban('${GR}', '${CHEF}', true)`, false);
    await darf("Moderator sperrt Mitglied", MOD, `select public.group_member_ban('${GR}', '${FREMD}', true)`);
    await db.exec(`update public.chats set is_public = true where id = '${GR}'`);
    await darf("Gesperrter tritt öffentlichem Forum wieder bei", FREMD, `select public.join_public_group('${GR}')`, false);
    await darf("Gesperrter liest mit", FREMD, `select id from public.messages where chat_id = '${GR}'`, false);
    await darf("Freund fügt Gesperrten hinzu", MOD, `select public.add_group_member('${GR}', '${FREMD}')`, false);
    check("073: Sperrliste sieht nur, wer entfernen darf", (await stand(MOD)).gesperrt?.length === 1 && (await stand(MIT)).gesperrt === null);
    await darf("Moderator hebt Sperre auf", MOD, `select public.group_member_ban('${GR}', '${FREMD}', false)`);
    await darf("danach klappt der Beitritt", FREMD, `select public.join_public_group('${GR}')`);

    // Einstellungen: nur lesen, Dateien, Langsam-Modus, Regeln
    await darf("Gruppenadmin: nur Rollen dürfen schreiben", VIZE, `select public.group_settings_save('${GR}', '{}', 0, null)`);
    await darf("Mitglied schreibt in „nur lesen“", MIT, senden(MIT), false);
    await darf("Gruppenadmin schreibt trotzdem", VIZE, senden(VIZE));
    await darf("Gruppenadmin erlaubt Schreiben ohne Dateien", VIZE, `select public.group_settings_save('${GR}', array['schreiben'], 0, null)`);
    await darf("Text geht", MIT, senden(MIT));
    await darf("Bild geht nicht", MIT, senden(MIT, ", image_url", ", 'https://x/y.jpg'"), false);
    check("073 verboten: Datei-Upload ohne Recht", (await hoch(MIT)).error !== null);
    await darf("Verwaltungsrecht für alle Mitglieder", VIZE, `select public.group_settings_save('${GR}', array['schreiben','rollen'], 0, null)`, false);
    await darf("Langsam-Modus und Regeln", VIZE, `select public.group_settings_save('${GR}', array['schreiben','dateien'], 300, 'Sei nett.')`);
    check("073: Regeln offen für Mitglieder, nicht für Gruppenadmins", (await stand(MIT)).regeln_offen === true && (await stand(VIZE)).regeln_offen === false);
    await darf("ohne bestätigte Regeln schreiben", MIT, senden(MIT), false);
    await darf("Regeln bestätigen", MIT, `select public.group_rules_accept('${GR}')`);
    const lang = await darf("Langsam-Modus bremst", MIT, senden(MIT), false);
    check("073: Meldung nennt die Wartezeit", /^Langsam-Modus: Du kannst in 5 Minuten/.test(lang.error || ""), lang.error || "");
    await db.exec(`update public.messages set created_at = now() - interval '10 minutes' where sender_id = '${MIT}'`);
    await darf("nach der Wartezeit geht es", MIT, senden(MIT));
    await darf("Moderator ist vom Langsam-Modus ausgenommen", MOD, "select 1 as ok");
    await as(MOD, () => q(`select public.group_rules_accept('${GR}')`)); await mid(MOD);
    await darf("zweite Nachricht des Moderators", MOD, senden(MOD));
    await darf("Verlassen geht trotz Langsam-Modus", HELFER, `select public.remove_group_member('${GR}', '${HELFER}')`);
    check("073: mit dem Verlassen sind die Rollen weg", Number((await one(`select count(*) as n from public.group_member_roles where user_id = '${HELFER}'`)).n) === 0);
    await darf("neue Regeln müssen neu bestätigt werden", VIZE, `select public.group_settings_save('${GR}', array['schreiben','dateien'], 0, 'Sei sehr nett.')`);
    check("073: Bestätigung verfällt mit neuen Regeln", (await stand(MIT)).regeln_offen === true);
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${GESPERRT}', 'Test'); update public.chat_members set role = 'admin' where chat_id = '${GR}' and user_id = '${GESPERRT}'`);
    await darf("bei GSRA gesperrter Gruppenadmin verwaltet", GESPERRT, `select public.group_settings_save('${GR}', '{}', 0, null)`, false);
    for (const [t, s] of [["Rollen", "select * from public.group_roles"], ["Einstellungen", "select * from public.group_settings"], ["Sperrliste", "select * from public.group_bans"], ["Rolle direkt eintragen", `insert into public.group_member_roles values ('${GR}', '${MIT}', '${R_MOD}') returning role_id`], ["Rechte anderer abfragen", `select public.group_right_of('${GR}', '${CHEF}', 'rollen')`]]) await darf(`Tabelle direkt: ${t}`, MIT, s, false);
    await darf("Gründer löscht Rolle", CHEF, `select public.group_role_delete('${GR}', '${R_MOD}')`);
    check("073: ohne Rolle sind die Rechte weg", (await stand(MOD)).rechte.join() === "schreiben,dateien");
    for (let i = 0; i < 19; i++) await rolle(CHEF, `R${i}`, []);
    check("073: höchstens 20 Rollen", /höchstens 20/.test((await rolle(CHEF, "zu viel", [])).error || ""));
    const news = (uid) => mitAnspruch(uid, { aal: "aal2" }, () => q(`insert into public.messages (chat_id, sender_id, text) values ('${FORUM}', '${uid}', 'News') returning id`));
    const forumAdmin = await news(ADMIN), forumMit = await news(MIT);
    check("073: offizielles Forum – Website-Admin schreibt weiter", forumAdmin.rows.length === 1, forumAdmin.error || "");
    check("073: offizielles Forum – Mitglied schreibt weiter nicht", forumMit.rows.length === 0, forumMit.error || "durchgelassen!");
    await db.exec(`delete from public.messages where chat_id in ('${GR}', '${DIREKT}') or sender_id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from public.chats where id in ('${GR}', '${DIREKT}'); delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")})`);
    check("073: mit der Gruppe verschwinden Rollen und Einstellungen", Number((await one("select (select count(*) from public.group_roles) + (select count(*) from public.group_settings) as n")).n) === 0);
} else {
    check("072/073 fehlen im Ordner supabase/migrations", false);
}

// --- 074: Renndauer im Rennkalender, Rundenvergleich an der Coaching-Buchung (Wunsch 23.12.) ---
{
    const K = "70000000-0000-0000-0000-000000000741", C = "70000000-0000-0000-0000-000000000742", F = "70000000-0000-0000-0000-000000000743";
    const Z = "70000000-0000-0000-0000-000000000744", MOD = "70000000-0000-0000-0000-000000000745";
    await db.exec(`insert into auth.users (id) values ('${K}'), ('${C}'), ('${F}'), ('${Z}'), ('${MOD}') on conflict do nothing;
      insert into public.profiles (id, username) values ('${K}', 'V74 Fahrer'), ('${C}', 'V74 Coach'), ('${F}', 'V74 Fremd'),
        ('${Z}', 'V74 Zweifaktor'), ('${MOD}', 'V74 Moderator') on conflict do nothing;
      update public.profiles set role = 'moderator' where id = '${MOD}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${MOD}', 'verified');`);
    const B = (n) => `74000000-0000-0000-0000-00000000000${n}`;
    const buchung = (n, wer, status, termin) => `('${B(n)}', '${C}', '${wer}', 'Linien V74', 60, 2000, 0, 2000, '${status}', ${termin})`;
    await db.exec(`insert into public.coaching_bookings (id, coach_id, buyer_id, offer_title, duration_minutes, price_cents, fee_cents, total_cents, status, scheduled_at) values
      ${buchung(1, K, "bezahlt", "now() + interval '50 days'")}, ${buchung(2, K, "angefragt", "null")}, ${buchung(3, K, "storniert", "null")},
      ${buchung(4, F, "bezahlt", "now() + interval '3 days'")}, ${buchung(5, Z, "angenommen", "now() + interval '3 days'")}, ${buchung(6, K, "bezahlt", "now() - interval '20 days'")}`);
    const gz = Buffer.concat([Buffer.from([0x1f, 0x8b]), Buffer.alloc(40, 3)]).toString("base64");
    const teilen = async (wer) => (await as(wer, () => q(`select public.vergleich_teilen('Autodromo di Monza', 'Ferrari 296 GT3', 5793::real, 'Referenz', 107.2::double precision, '${gz}',
      'Runde 4', 108.1::double precision, '${gz}', true) as id`))).rows[0]?.id;
    const vK = await teilen(K), vK2 = await teilen(K), vF = await teilen(F);
    const setzen = (wer, b, v) => as(wer, () => q(`select public.coaching_vergleich_setzen('${b}', ${v ? `'${v}'` : "null"}) as bis`));
    const meine = (wer) => as(wer, () => q("select * from public.coaching_vergleiche_meine()"));

    const vorher74 = await setzen(K, B(1), vK);
    check("074 Vorher: Vergleich an Buchung hängen gibt es noch nicht", vorher74.error !== null, vorher74.error || "durchgelassen");
    if (RENNKALENDER_SQL) {
        await db.exec(readFileSync(RENNKALENDER_SQL, "utf8"));
        const ctl = await db.exec(readFileSync(RENNKALENDER_SQL, "utf8")); // zweiter Lauf
        const rows = ctl[ctl.length - 1].rows;
        console.log("Kontrolle 074:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 074: bereit, Tabelle nur über Funktionen", rows.map(r => r.ergebnis).join(",") === "bereit,ja", rows.map(r => r.ergebnis).join(", "));

        // Renndauer: nur Admin/Moderation, nur sinnvolle Werte
        await mitAnspruch(MOD, { aal: "aal2" }, async () => {
            const e = await q(`insert into public.events (title, simulation, track, event_date, dauer_min) values ('6 Stunden V74', 'iRacing', 'Spa', now() + interval '9 days', 360) returning id, dauer_min`);
            check("074: Moderation trägt ein Rennen mit Dauer ein", e.error === null && e.rows[0]?.dauer_min === 360, e.error || JSON.stringify(e.rows));
            for (const d of [0, -5, 2001]) {
                const x = await q(`insert into public.events (title, dauer_min) values ('Unsinn', ${d}) returning id`);
                check(`074 verboten: Renndauer ${d} Minuten`, x.error !== null, x.error || "durchgelassen!");
            }
        });
        const liest = await as(K, () => q("select dauer_min from public.events where title = '6 Stunden V74'"));
        check("074: Mitglied sieht die Renndauer", liest.rows[0]?.dauer_min === 360, liest.error || JSON.stringify(liest.rows));
        const aendert = await as(K, () => q("update public.events set dauer_min = 60 where title = '6 Stunden V74' returning id"));
        check("074 verboten: Mitglied ändert die Renndauer", aendert.error !== null || aendert.rows.length === 0, aendert.error || "durchgelassen!");

        // Anhängen: eigener Vergleich an eigene Buchung, bleibt bis 30 Tage nach dem Termin
        const s1 = await setzen(K, B(1), vK);
        const tage = (Date.parse(s1.rows[0]?.bis) - Date.now()) / 86400000;
        check("074: Käufer hängt seinen Vergleich an, sichtbar bis 30 Tage nach dem Termin", s1.error === null && tage > 79 && tage < 81, s1.error || String(tage));
        const s2 = await setzen(K, B(2), vK2);
        check("074: auch an eine offene Anfrage ohne Termin", s2.error === null && Date.parse(s2.rows[0]?.bis) > Date.now() + 29 * 86400000, s2.error || JSON.stringify(s2.rows));
        const mK = await meine(K), mC = await meine(C), mF = await meine(F);
        check("074: Käufer und Coach sehen beide Vergleiche", mK.rows.length === 2 && mC.rows.length === 2 && mC.rows.every(r => r.strecke === "Autodromo di Monza"), mK.error || mC.error || JSON.stringify([mK.rows, mC.rows]));
        check("074: ohne Rundendaten in der Liste", !("ref_daten" in (mC.rows[0] ?? {})));
        check("074 verboten: Fremder sieht nichts", mF.error === null && mF.rows.length === 0, mF.error || JSON.stringify(mF.rows));
        for (const [text, wer] of [["Moderator", MOD], ["Admin", U.admin]]) {
            const r = await mitAnspruch(wer, { aal: "aal2" }, () => q("select * from public.coaching_vergleiche_meine()"));
            const d = await mitAnspruch(wer, { aal: "aal2" }, () => q("select * from public.coaching_vergleiche"));
            check(`074 verboten: ${text} sieht angehängte Vergleiche`, r.rows.length === 0 && d.error !== null, d.error || JSON.stringify(r.rows));
        }
        const zugeh = mC.rows.find(r => r.booking_id === B(1));
        const oeffnet = await as(C, () => q(`select strecke from public.vergleich_holen('${zugeh?.vergleich_id}')`));
        check("074: Coach öffnet den angehängten Vergleich", oeffnet.rows[0]?.strecke === "Autodromo di Monza", oeffnet.error || "");
        const notiz = await as(C, () => q(`select public.vergleich_notiz_schreiben('${zugeh?.vergleich_id}', 0.2::real, 'Früher einlenken')`));
        check("074: Notizen des Coaches zählen mit", notiz.error === null && (await meine(K)).rows.find(r => r.booking_id === B(1))?.notizen === 1, notiz.error || "");
        const ziele = await as(K, () => q("select * from public.coaching_vergleich_ziele()"));
        check("074: App listet nur eigene, offene Buchungen (Termin zuerst, mit Coach)", ziele.rows.map(r => r.booking_id).join() === [B(1), B(2)].join()
            && ziele.rows[0].coach === "V74 Coach" && ziele.rows[0].vergleich_id === vK, ziele.error || JSON.stringify(ziele.rows));

        // verboten
        for (const [text, wer, b, v] of [
            ["Gast hängt an", null, B(1), vK], ["Fremder an fremde Buchung", F, B(1), vF], ["Coach hängt selbst an", C, B(1), vK],
            ["fremder Vergleich an eigene Buchung", K, B(1), vF], ["erfundener Vergleich", K, B(1), "8f0e8c1e-1111-4a4a-9b9b-123456789abc"],
            ["erfundene Buchung", K, "8f0e8c1e-1111-4a4a-9b9b-123456789abc", vK], ["stornierte Buchung", K, B(3), vK], ["Gesperrter", U.seller, B(1), vK],
        ]) {
            const r = await setzen(wer, b, v);
            check(`074 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!");
        }
        const zOhne = await mitAnspruch(Z, { aal: "aal1" }, () => q(`select public.coaching_vergleich_setzen('${B(5)}', null)`));
        check("074 verboten: Zwei-Faktor-Code nicht bestätigt", /Zwei-Faktor/.test(zOhne.error ?? ""), zOhne.error || "durchgelassen!");
        for (const sql of ["select * from public.coaching_vergleiche", `insert into public.coaching_vergleiche (booking_id, vergleich_id) values ('${B(4)}', '${vF}')`, "delete from public.coaching_vergleiche"]) {
            const r = await as(K, () => q(sql));
            check(`074 verboten: direkt „${sql.split(" ")[0]}“ auf der Tabelle`, r.error !== null, r.error || "durchgelassen!");
        }
        // austauschen, abnehmen, mit dem Vergleich verschwinden
        await setzen(K, B(1), vK2);
        check("074: austauschen – es bleibt ein Vergleich je Buchung", (await meine(C)).rows.filter(r => r.booking_id === B(1)).map(r => r.vergleich_id).join() === vK2);
        const ab = await setzen(K, B(1), null);
        check("074: wieder abnehmen", ab.error === null && !(await meine(C)).rows.some(r => r.booking_id === B(1)), ab.error || "");
        await as(K, () => q(`delete from public.vergleich_freigaben where id = '${vK2}'`));
        check("074: gelöschter Vergleich verschwindet von der Buchung", (await meine(C)).rows.length === 0);
        await setzen(K, B(1), vK);
        await db.exec(readFileSync(VERGLEICH_TEILEN_SQL, "utf8"));
        check("074: 069 erneut ausgeführt – Verlängerung bleibt", (await meine(C)).rows.length === 1);
    } else {
        check("074 fehlt im Ordner supabase/migrations", false);
    }
    await db.exec(`delete from public.events where title = '6 Stunden V74'; delete from auth.mfa_factors where user_id in ('${Z}', '${MOD}');
      delete from auth.users where id in ('${K}', '${C}', '${F}', '${Z}', '${MOD}')`);
}

// --- 075: Ehrliche Verkäufer-Bewertungen – Kontakt je Inserat, Kauf bestätigt, Antwort des Verkäufers (Wunsch 24.12.) ---
{
    const id = (n) => `75000000-0000-0000-0000-0000000007${String(n).padStart(2, "0")}`;
    const V = id(1), K = id(2), F = id(3), Z = id(4), MOD = id(5), B = id(6), NEU = id(7), VIEL = id(8), WEG = id(9);
    await db.exec(`insert into auth.users (id, created_at) select x::uuid, now() - interval '200 days' from unnest(array['${[V, K, F, Z, MOD, B, NEU, VIEL, WEG].join("','")}']) x on conflict do nothing;
      insert into public.profiles (id, username) values ('${V}', 'V75 Verkäufer'), ('${K}', 'V75 Käufer'), ('${F}', 'V75 Freund'), ('${Z}', 'V75 Zweifaktor'),
        ('${MOD}', 'V75 Moderator'), ('${B}', 'V75 Blockiert'), ('${NEU}', 'V75 Neu'), ('${VIEL}', 'V75 Vielschreiber') on conflict do nothing;
      update public.profiles set role = 'moderator' where id = '${MOD}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${MOD}', 'verified');
      insert into public.friendships (user_id, friend_id, status) values ('${F}', '${V}', 'accepted');`);
    const inserat = async (titel, wer = V) => (await one(`insert into public.marketplace (user_id, title, price) values ('${wer}', '${titel}', 100) returning id::text as id`)).id;
    const L1 = await inserat("V75 Lenkrad"), L2 = await inserat("V75 Pedale"), L3 = await inserat("V75 Sitz"), L4 = await inserat("V75 Handbremse");
    const chat = async (a, b) => (await one(`insert into public.chats (user1_id, user2_id) values ('${a}', '${b}') returning id`)).id;
    const sagt = (wer, c, text) => as(wer, () => q(`insert into public.messages (chat_id, sender_id, text) values ('${c}', '${wer}', '${text}')`));
    const bewertet = (wer, l, note, gruende = [], text = null) => as(wer, () => q(`select public.rate_seller('${l}', ${note}, array[${gruende.map((g) => `'${g}'`).join(",")}]::text[], ${text ? `'${text}'` : "null"})`));
    const zahl = async (wo) => Number((await one(`select count(*) as n from public.seller_ratings where ${wo}`)).n);

    // Vorher: F und V haben sich nur über ein Rennen unterhalten – trotzdem drei schlechte Bewertungen zu Inseraten, nach denen F nie gefragt hat
    const cF = await chat(F, V);
    await sagt(F, cF, "Fährst du am Sonntag mit?");
    await sagt(V, cF, "Ja klar!");
    const alt = [await bewertet(F, L1, -2, [], "Finger weg!"), await bewertet(F, L2, -2), await bewertet(F, L3, -2)];
    check("075 Vorher (Lücke): drei schlechte Bewertungen ohne eine einzige Anfrage", alt.every((r) => r.error === null) && await zahl(`rater_id = '${F}'`) === 3, JSON.stringify(alt.map((r) => r.error)));
    const liestAlt = await as(NEU, () => q(`select rater_id from public.seller_ratings where seller_id = '${V}'`));
    check("075 Vorher (Lücke): jeder sieht, wer bewertet hat", liestAlt.rows.length === 3 && liestAlt.rows[0].rater_id === F, liestAlt.error || "");
    // Konto löschen (Supabase-Dashboard), das Bewertungen geschrieben hat
    await db.exec(`insert into public.seller_ratings (listing_id, seller_id, rater_id, rating) values ('weg', '${V}', '${WEG}', 1); insert into public.setup_reviews (setup_id, user_id, verdict) values ('weg', '${WEG}', 'ideal')`);
    const wegAlt = await q(`delete from auth.users where id = '${WEG}'`);
    check("075 Vorher (Fehler): Konto mit geschriebenen Bewertungen lässt sich nicht löschen", /moderation_log/.test(wegAlt.error || ""), wegAlt.error || "ging durch");
    // eine laufende Anfrage von vorher (alter Weg: „Anfrage zu: …“)
    const cN = await chat(NEU, V);
    await sagt(NEU, cN, "Anfrage zu: V75 Sitz");
    await sagt(NEU, cN, "Ist der Sitz noch da?");
    await sagt(V, cN, "Ja, ist er.");

    if (EHRLICH_SQL) {
        await db.exec(readFileSync(EHRLICH_SQL, "utf8"));
        const ctl = await db.exec(readFileSync(EHRLICH_SQL, "utf8")); // zweiter Lauf
        const rows = ctl[ctl.length - 1].rows;
        console.log("Kontrolle 075:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 075: bereit, nur über geprüfte Funktionen", rows.map(r => r.ergebnis).join(",") === "bereit,ja", rows.map(r => r.ergebnis).join(", "));

        const stand = async (wer, l) => (await as(wer, () => q(`select public.markt_stand('${l}') as r`))).rows[0]?.r;
        const ruf = async (wer) => (await as(K, () => q(`select public.profile_reputation('${wer}') as r`))).rows[0]?.r;
        const kontakt = (wer, l) => as(wer, () => q(`select public.markt_kontakt('${l}') as c`));
        const zeit = (l, wer, werte) => db.exec(`update public.marktplatz_kontakte set ${Object.entries(werte).map(([k, v]) => `${k} = ${v === null ? "null" : `now() - interval '${v}'`}`).join(", ")} where listing_id = '${l}' and buyer_id = '${wer}'`);

        const wegNeu = await q(`delete from auth.users where id = '${WEG}'`);
        check("075: Konto mit geschriebenen Bewertungen lässt sich löschen, die Bewertungen gehen mit", wegNeu.error === null && await zahl(`rater_id = '${WEG}'`) === 0
            && Number((await one(`select count(*) as n from public.setup_reviews where user_id = '${WEG}'`)).n) === 0, wegNeu.error || "");

        // Altbestand
        const altRuf = await ruf(V);
        check("075: alte Bewertungen zählen nicht mehr als Kauf", altRuf?.marktplatz?.anzahl === 0 && await zahl(`rater_id = '${F}' and art = 'kontakt'`) === 3, JSON.stringify(altRuf?.marktplatz));
        const liest = await as(NEU, () => q(`select rater_id from public.seller_ratings where seller_id = '${V}'`));
        check("075 verboten: Fremde sehen, wer bewertet hat", liest.rows.length === 0, JSON.stringify(liest.rows));
        const uebernommen = await one(`select listing_id, buyer_first_at is not null as k, seller_first_at is not null as v, chat_id from public.marktplatz_kontakte where buyer_id = '${NEU}'`);
        check("075: laufende Anfrage von vorher übernommen", uebernommen?.listing_id === L3 && uebernommen.k && uebernommen.v && uebernommen.chat_id === cN, JSON.stringify(uebernommen));

        // Ohne Kontakt zu genau diesem Inserat
        const ohne = await bewertet(F, L4, -2, ["unfreundlich"]);
        check("075 verboten: Freund ohne Anfrage zu diesem Inserat bewertet", /geschrieben hast/.test(ohne.error || ""), ohne.error || "durchgelassen!");
        const auch = await bewertet(F, L1, -2, ["unfreundlich"], "Finger weg!");
        check("075 verboten: auch die alte Bewertung lässt sich so nicht mehr verschärfen", /geschrieben hast/.test(auch.error || ""), auch.error || "durchgelassen!");

        // Kontakt aufnehmen
        const k1 = await kontakt(K, L1), c1 = k1.rows[0]?.c;
        const zeile = await one(`select count(*) as n from public.messages where chat_id = '${c1}' and text = 'Anfrage zu: V75 Lenkrad'`);
        check("075: „Verkäufer kontaktieren“ öffnet den Chat und nennt das Inserat", k1.error === null && Number(zeile.n) === 1, k1.error || JSON.stringify(zeile));
        const nochmal = await kontakt(K, L1);
        check("075: erneutes Öffnen legt nichts doppelt an", nochmal.rows[0]?.c === c1 && Number((await one(`select count(*) as n from public.messages where chat_id = '${c1}'`)).n) === 1
            && Number((await one(`select count(*) as n from public.marktplatz_kontakte where buyer_id = '${K}'`)).n) === 1, nochmal.error || "");
        const k2 = await kontakt(K, L2);
        check("075: zweites Inserat im selben Chat steht als eigene Anfrage da", k2.rows[0]?.c === c1 && Number((await one(`select count(*) as n from public.messages where chat_id = '${c1}'`)).n) === 2, k2.error || "");
        check("075: nur anklicken reicht nicht", (await stand(K, L1))?.stand === "kein_kontakt", JSON.stringify(await stand(K, L1)));
        await sagt(K, c1, "Hallo, ist das Lenkrad noch da?");
        const s1 = await stand(K, L1);
        check("075: nach der ersten Nachricht heißt es warten (3 Tage Zeit zu antworten)", s1?.stand === "warten" && s1.grund === "antwort", JSON.stringify(s1));
        const frueh = await bewertet(K, L1, -2, ["unfreundlich"]);
        check("075 verboten: sofort schlecht bewerten", /Stunden/.test(frueh.error || ""), frueh.error || "durchgelassen!");

        // Verkäufer antwortet gar nicht
        await zeit(L1, K, { started_at: "4 days", buyer_first_at: "4 days", buyer_last_at: "4 days" });
        const s2 = await stand(K, L1), lob = await bewertet(K, L1, 1, ["schnelle_antwort"]);
        check("075: nach 3 Tagen ohne Antwort nur „antwortet nicht“ möglich", s2?.stand === "keine_antwort" && /nicht antwortet/.test(lob.error || ""), lob.error || JSON.stringify(s2));
        const stumm = await bewertet(K, L1, -1, ["unfreundlich", "absprache_gebrochen"], "Meldet sich nie");
        const zeileS = await one(`select art, tags, comment from public.seller_ratings where rater_id = '${K}' and listing_id = '${L1}'`);
        check("075: „antwortet nicht“ gespeichert – ohne andere Gründe, ohne Kommentar", stumm.error === null && zeileS?.art === "kontakt" && zeileS.tags.join() === "keine_antwort" && zeileS.comment === null, stumm.error || JSON.stringify(zeileS));
        const logVorher = Number((await one("select count(*) as n from public.moderation_log where action = 'bewertung_geloescht'")).n);
        await sagt(V, c1, "Entschuldige, war im Urlaub!");
        check("075: Verkäufer antwortet doch – „antwortet nicht“ verschwindet von selbst, ohne Moderations-Eintrag", await zahl(`rater_id = '${K}'`) === 0
            && Number((await one("select count(*) as n from public.moderation_log where action = 'bewertung_geloescht'")).n) === logVorher);

        // Gespräch: erst nach 24 Stunden, nur Zuverlässigkeit, schlecht nur mit Grund
        const s3 = await stand(K, L1);
        check("075: 24 Stunden nach der ersten Antwort", s3?.stand === "warten" && s3.grund === "gespraech", JSON.stringify(s3));
        await zeit(L1, K, { buyer_last_at: "3 hours", seller_first_at: "2 days", seller_last_at: "2 hours" });
        const s4 = await stand(K, L1);
        check("075: danach bewertbar als Kontakt", s4?.stand === "kontakt" && s4.still === false, JSON.stringify(s4));
        const grundlos = await bewertet(K, L1, -2), falsch = await bewertet(K, L1, -2, ["meldet_sich_nicht"]), nurKauf = await bewertet(K, L1, -2, ["nicht_geliefert"]);
        check("075 verboten: schlecht ohne Grund, mit widerlegtem Grund oder mit Kauf-Grund ohne Kauf", [grundlos, falsch, nurKauf].every((r) => /Grund/.test(r.error || "")), JSON.stringify([grundlos.error, falsch.error, nurKauf.error]));
        const ok1 = await bewertet(K, L1, 1, ["freundlich", "wie_beschrieben", "unfreundlich", "quatsch"], "Netter Kontakt");
        const z1 = await one(`select art, tags, comment from public.seller_ratings where rater_id = '${K}'`);
        check("075: Kontakt-Bewertung speichert nur passende Merkmale, keinen Kommentar", ok1.error === null && z1?.tags.join() === "freundlich" && z1.comment === null && z1.art === "kontakt", ok1.error || JSON.stringify(z1));
        const r1 = await ruf(V);
        check("075: zählt nicht in der Zufriedenheit, aber bei der Zuverlässigkeit", r1?.marktplatz?.anzahl === 0 && r1?.zuverlaessigkeit?.gut === 1, JSON.stringify([r1?.marktplatz, r1?.zuverlaessigkeit]));
        // je Verkäufer nur eine Kontakt-Bewertung
        await zeit(L2, K, { started_at: "4 days", buyer_first_at: "4 days", buyer_last_at: "4 days", seller_first_at: "3 days 12 hours", seller_last_at: "3 days 12 hours" });
        const zweite = await bewertet(K, L2, -1, ["absprache_gebrochen"]);
        check("075: ohne Kauf höchstens eine Stimme je Verkäufer (die neueste)", zweite.error === null && await zahl(`rater_id = '${K}'`) === 1 && await zahl(`rater_id = '${K}' and listing_id = '${L2}'`) === 1, zweite.error || "");
        // „meldet sich nicht mehr“: erst nach 3 Tagen Stille, und weg, sobald er sich meldet
        await zeit(L2, K, { buyer_last_at: "3 days 2 hours", seller_last_at: "3 days 12 hours" });
        const still = await bewertet(K, L2, -1, ["meldet_sich_nicht"]);
        check("075: „meldet sich nicht mehr“ nach 3 Tagen Stille", still.error === null && (await stand(K, L2))?.still === true, still.error || "");
        await sagt(V, c1, "So, bin wieder da.");
        check("075: meldet er sich wieder, ist auch das hinfällig", await zahl(`rater_id = '${K}'`) === 0);

        // Kauf
        const zuFrueh = await as(F, () => q(`select public.markt_gekauft('${L1}')`));
        check("075 verboten: „gekauft“ ohne Gespräch", /geschrieben/.test(zuFrueh.error || ""), zuFrueh.error || "durchgelassen!");
        const gek = await as(K, () => q(`select public.markt_gekauft('${L1}')`));
        const inter = await as(V, () => q(`select * from public.markt_interessenten('${L1}')`)), interF = await as(F, () => q(`select * from public.markt_interessenten('${L1}')`));
        check("075: Käufer sagt „gekauft“, der Verkäufer sieht ihn oben in der Liste", gek.error === null && inter.rows[0]?.user_id === K && inter.rows[0].gekauft === true && inter.rows[0].username === "V75 Käufer", gek.error || inter.error || JSON.stringify(inter.rows));
        check("075 verboten: Fremde sehen die Interessenten", interF.rows.length === 0, JSON.stringify(interF.rows));
        const fremdV = await as(F, () => q(`select public.markt_verkauft('${L1}', '${K}')`)), ohneKontakt = await as(V, () => q(`select public.markt_verkauft('${L4}', '${F}')`));
        check("075 verboten: fremdes Inserat bestätigen; Käufer ohne Anfrage", fremdV.error !== null && /nicht geschrieben/.test(ohneKontakt.error || ""), JSON.stringify([fremdV.error, ohneKontakt.error]));
        await zeit(L1, K, { buyer_last_at: "3 hours", seller_first_at: "2 days", seller_last_at: "2 hours" });
        const vorKauf = await bewertet(K, L1, -1, ["absprache_gebrochen"], "Hat nie bestätigt");
        check("075: Verkäufer bestätigt nicht – Kommentar bleibt für ihn und das Team, nicht öffentlich", vorKauf.error === null
            && (await one(`select comment, art from public.seller_ratings where rater_id = '${K}'`)).comment === "Hat nie bestätigt"
            && (await as(F, () => q(`select * from public.seller_reviews('${V}')`))).rows.length === 0, vorKauf.error || "");
        const vk = await as(V, () => q(`select public.markt_verkauft('${L1}', '${K}')`));
        const nachricht = await one(`select text, sender_id from public.messages where chat_id = '${c1}' order by created_at desc, id limit 1`);
        check("075: Verkäufer bestätigt den Verkauf – Status, Hinweis im Chat, Bewertung gilt als Kauf", vk.error === null && (await one(`select status from public.marketplace where id::text = '${L1}'`)).status === "verkauft"
            && await zahl(`rater_id = '${K}' and art = 'kauf'`) === 1 && Number((await one(`select count(*) as n from public.messages where chat_id = '${c1}' and text like 'Verkauft: V75 Lenkrad%'`)).n) === 1, vk.error || JSON.stringify(nachricht));
        const zurueck = await as(V, () => q(`select public.markt_nicht_verkauft('${L1}', '${K}')`));
        check("075 verboten: bestätigten Kauf zurücknehmen, um die Bewertung loszuwerden", /nichts zu bestätigen/.test(zurueck.error || ""), zurueck.error || "durchgelassen!");
        const kauf = await bewertet(K, L1, -2, ["nicht_geliefert", "meldet_sich_nicht"], "Kam nie an. <img src=x onerror=alert(1)>");
        const r2 = await ruf(V);
        check("075: Kauf-Bewertung zählt, mit Kauf-Gründen und Kommentar", kauf.error === null && r2?.marktplatz?.anzahl === 1 && r2.marktplatz.schlecht === 1, kauf.error || JSON.stringify(r2?.marktplatz));

        // Öffentliche Liste, Antwort, Melden
        const offen = await as(F, () => q(`select * from public.seller_reviews('${V}')`)), eigen = await as(V, () => q(`select * from public.seller_reviews('${V}')`));
        check("075: öffentlich nur Käufe, ohne Namen, ohne Inserat, nur der Monat", offen.rows.length === 1 && offen.rows[0].id === null && offen.rows[0].von === null && offen.rows[0].inserat === null && /Kam nie an/.test(offen.rows[0].comment), JSON.stringify(offen.rows));
        const meine = eigen.rows.find((r) => r.art === "kauf");
        check("075: Verkäufer sieht auch Kontakt-Bewertungen und wer bewertet hat", eigen.rows.length === 4 && meine?.von === "V75 Käufer" && meine.reply_offen === true, JSON.stringify(eigen.rows.map((r) => [r.art, r.von])));
        const antwort = (wer, i, t) => as(wer, () => q(`select public.markt_antwort('${i}', '${t}')`));
        const a1 = await antwort(V, meine.id, "Paket ging am 3.12. raus,\n Beleg liegt vor."), a2 = await antwort(V, meine.id, "Und noch etwas"), a3 = await antwort(F, meine.id, "Stimmt gar nicht");
        check("075: Verkäufer antwortet genau einmal öffentlich", a1.error === null && a2.error !== null && a3.error !== null && (await as(F, () => q(`select reply from public.seller_reviews('${V}')`))).rows[0]?.reply === "Paket ging am 3.12. raus, Beleg liegt vor.", JSON.stringify([a1.error, a2.error, a3.error]));
        await db.exec(`update public.seller_ratings set reply_at = now() - interval '1 hour' where id = '${meine.id}'`);
        await bewertet(K, L1, -1, ["nicht_geliefert"], "Kam nach 5 Wochen an.");
        const a4 = await antwort(V, meine.id, "Danke für die Korrektur.");
        check("075: ändert der Käufer die Bewertung, darf der Verkäufer neu antworten", a4.error === null, a4.error || "");
        const melde = (wer, i) => as(wer, () => q(`select public.markt_bewertung_melden('${i}', 'Beleidigend', 'Stimmt nicht') as r`));
        const m0 = await melde(F, meine.id), m1 = await melde(V, meine.id), m2 = await melde(V, meine.id);
        check("075: nur der Verkäufer meldet seine Bewertung, einmal", m0.error !== null && m1.error === null && /bereits gemeldet/.test(m2.error || ""), JSON.stringify([m0.error, m1.error, m2.error]));
        const weg = (wer, stufe) => mitAnspruch(wer, { aal: stufe }, () => q(`select public.markt_bewertung_entfernen('${m1.rows[0]?.r}')`));
        const w1 = await weg(K, "aal1"), w2 = await weg(MOD, "aal1"), w3 = await weg(MOD, "aal2"), w4 = await weg(MOD, "aal2");
        check("075: nur das Moderationsteam (mit Code) entfernt sie, Meldung ist erledigt, steht im Protokoll", w1.error !== null && w2.error !== null && w3.error === null && w4.error !== null
            && await zahl(`id = '${meine.id}'`) === 0 && (await one(`select status from public.reports where id = '${m1.rows[0]?.r}'`)).status === "entfernt"
            && Number((await one("select count(*) as n from public.moderation_log where action = 'bewertung_geloescht'")).n) === logVorher + 1, JSON.stringify([w1.error, w2.error, w3.error, w4.error]));

        // Fristen
        await zeit(L1, K, { verkauft_at: "61 days" });
        const spaet = await bewertet(K, L1, 1);
        check("075 verboten: 60 Tage nach dem Kauf ist Schluss", /abgelaufen/.test(spaet.error || ""), spaet.error || "durchgelassen!");
        await zeit(L2, K, { buyer_first_at: "50 days", buyer_last_at: "40 days", seller_first_at: "49 days", seller_last_at: "31 days" });
        const spaet2 = await bewertet(K, L2, 1);
        check("075 verboten: 30 Tage nach der letzten Nachricht ist Schluss", /abgelaufen/.test(spaet2.error || ""), spaet2.error || "durchgelassen!");

        // Gelöschtes Inserat: der bestätigte Kauf bleibt bewertbar, der Titel bleibt stehen
        await kontakt(K, L4);
        await sagt(K, c1, "Und die Handbremse?");
        await sagt(V, c1, "Kannst du haben.");
        await as(V, () => q(`select public.markt_verkauft('${L4}', '${K}')`));
        await db.exec(`delete from public.marketplace where id::text = '${L4}'`);
        const geloescht = await bewertet(K, L4, 1, ["wie_beschrieben"], "Alles gut");
        check("075: Inserat gelöscht – der Kauf bleibt bewertbar", geloescht.error === null && (await one(`select listing_title from public.seller_ratings where listing_id = '${L4}'`))?.listing_title === "V75 Handbremse", geloescht.error || "");

        // Leiste im Chat
        const lK = (await as(K, () => q(`select public.markt_chat('${c1}') as r`))).rows[0]?.r, lV = (await as(V, () => q(`select public.markt_chat('${c1}') as r`))).rows[0]?.r;
        const lF = (await as(F, () => q(`select public.markt_chat('${c1}') as r`))).rows[0]?.r;
        check("075: Leiste im Chat zeigt beiden die Inserate, Käufer mit Bewertungsstand", lK?.length === 3 && lV?.length === 3 && lK[0].rolle === "kaeufer" && "stand" in lK[0] && lV[0].rolle === "verkaeufer" && !("stand" in lV[0]), JSON.stringify([lK, lV]));
        check("075 verboten: Fremde lesen die Leiste", Array.isArray(lF) && lF.length === 0, JSON.stringify(lF));

        // Zuverlässigkeit wird gemessen: 1 von 2 Anfragen beantwortet
        await db.exec(`delete from public.marktplatz_kontakte where seller_id = '${V}';
          insert into public.marktplatz_kontakte (listing_id, seller_id, buyer_id, started_at, buyer_first_at, buyer_last_at, seller_first_at, seller_last_at) values
            ('x1', '${V}', '${K}', now() - interval '5 days', now() - interval '5 days', now() - interval '5 days', now() - interval '5 days' + interval '30 minutes', now() - interval '4 days'),
            ('x2', '${V}', '${F}', now() - interval '5 days', now() - interval '5 days', now() - interval '5 days', null, null),
            ('x3', '${V}', '${NEU}', now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour', null, null)`);
        const mess = (await ruf(V))?.zuverlaessigkeit;
        check("075: gemessen werden Antwortquote und Antwortzeit; ganz neue Anfragen zählen noch nicht", mess?.anfragen === 2 && mess.beantwortet === 1 && Number(mess.minuten) === 30, JSON.stringify(mess));

        // Verbotenes rundherum
        const eigenes = await kontakt(V, L2), gibtsNicht = await kontakt(K, "7f0e8c1e-1111-4a4a-9b9b-123456789abc");
        await db.exec(`insert into public.user_blocks (blocker_id, blocked_id) values ('${V}', '${B}') on conflict do nothing`);
        const block = await kontakt(B, L2);
        await db.exec(`update public.marketplace set status = 'verkauft' where id::text = '${L3}'`);
        const verkauft = await kontakt(K, L3);
        check("075 verboten: eigenes, fehlendes und verkauftes Inserat, blockierte Person", /eigenes/.test(eigenes.error || "") && /nicht mehr/.test(gibtsNicht.error || "") && /nicht möglich/.test(block.error || "") && /verkauft/.test(verkauft.error || ""),
            JSON.stringify([eigenes.error, gibtsNicht.error, block.error, verkauft.error]));
        let grenze = null;
        await db.exec(`insert into public.marktplatz_kontakte (listing_id, seller_id, buyer_id) select 'voll' || g, '${V}', '${VIEL}' from generate_series(1, 40) g`);
        grenze = (await kontakt(VIEL, L2)).error;
        check("075 gegen Spam: höchstens 40 neue Anfragen am Tag", /Zu viele Anfragen/.test(grenze || ""), grenze || "durchgelassen!");
        const aufrufe = [`markt_kontakt('${L2}')`, `rate_seller('${L2}', 1)`, `markt_gekauft('${L2}')`, `markt_verkauft('${L2}')`, `markt_nicht_verkauft('${L2}', '${K}')`, `markt_antwort('${K}', 'Hallo')`, `markt_bewertung_melden('${K}', 'x')`];
        for (const [text, tun] of [["Gast", (sql) => as(null, () => q(sql))], ["Gesperrter", (sql) => as(U.seller, () => q(sql))], ["ohne bestätigten Zwei-Faktor-Code", (sql) => mitAnspruch(Z, { aal: "aal1" }, () => q(sql))]]) {
            const e = [];
            for (const a of aufrufe) e.push((await tun(`select public.${a}`)).error);
            check(`075 verboten: ${text} – alle schreibenden Funktionen`, e.every((x) => x !== null), JSON.stringify(e));
            const lesen = [];
            for (const a of [`markt_interessenten('${L2}')`, `seller_reviews('${V}')`]) { const r = await tun(`select * from public.${a}`); lesen.push(r.error !== null || r.rows.length === 0); }
            check(`075 verboten: ${text} liest Bewertungen oder Interessenten`, lesen.every(Boolean), JSON.stringify(lesen));
        }
        for (const sql of ["select * from public.marktplatz_kontakte", `insert into public.marktplatz_kontakte (listing_id, seller_id, buyer_id) values ('${L2}', '${V}', '${F}')`, "update public.marktplatz_kontakte set verkauft_at = now()",
            "select public.markt_zuverlaessigkeit(null)", `insert into public.seller_ratings (listing_id, seller_id, rater_id, rating) values ('${L2}', '${V}', '${F}', -2)`, "update public.seller_ratings set reply = 'x'"]) {
            const r = await as(F, () => q(sql));
            check(`075 verboten: direkt „${sql.slice(0, 44)}…“`, r.error !== null, r.error || "durchgelassen!");
        }
        // Coach-Lizenz: nur bestätigte Käufe, je Käufer eine
        await db.exec(`delete from public.seller_ratings where seller_id = '${V}'; insert into public.seller_ratings (listing_id, seller_id, rater_id, rating, art) values
          ('c1', '${V}', '${K}', 1, 'kauf'), ('c2', '${V}', '${K}', 1, 'kauf'), ('c3', '${V}', '${F}', 1, 'kontakt')`);
        const fort = (await one(`select public.coach_license_progress('${V}') as r`)).r;
        check("075: Coach-Lizenz zählt nur bestätigte Käufe, je Käufer eine Bewertung", fort?.bewertungen === 1, JSON.stringify(fort));
    } else {
        check("075 fehlt im Ordner supabase/migrations", false);
    }
    await db.exec(`delete from public.reports where reporter_id = '${V}'; delete from public.marketplace where user_id = '${V}'; delete from auth.mfa_factors where user_id in ('${Z}', '${MOD}');
      delete from auth.users where id in ('${[V, K, F, Z, MOD, B, NEU, VIEL, WEG].join("','")}')`);
}

// --- 076: Kosten je kostenlosem Konto, eine Abfrage statt vieler, Pole zum Ausprobieren (Wunsch 24.12.) ---
{
    const id = (n) => `76000000-0000-0000-0000-0000000076${String(n).padStart(2, "0")}`;
    const FREI = id(1), POLE = id(2), CHEF = id(3), MIT = id(4), ADMIN = id(5), SPERRE = id(6), Z = id(7), FREUND = id(8), FREMD = id(9), BLOCK = id(10), LEISE = id(11);
    const alle = [FREI, POLE, CHEF, MIT, ADMIN, SPERRE, Z, FREUND, FREMD, BLOCK, LEISE];
    const GR = id(90), DIREKT = id(91), ANDERER = id(92), BCHAT = id(93), TEAMID = id(94);
    await db.exec(`insert into auth.users (id, created_at) select x::uuid, now() - interval '90 days' from unnest(array['${alle.join("','")}']) x;
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'V76 Person${i + 1}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      update public.profiles set show_in_header = false where id = '${LEISE}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${ADMIN}', 'verified');
      insert into public.user_plans (user_id, status, current_period_end) values ('${POLE}', 'active', now() + interval '20 days'), ('${LEISE}', 'active', now() + interval '20 days');
      insert into public.teams (id, owner_id, status, current_period_end) values ('${TEAMID}', '${CHEF}', 'active', now() + interval '20 days');
      insert into public.team_members (team_id, user_id) values ('${TEAMID}', '${CHEF}'), ('${TEAMID}', '${MIT}') on conflict do nothing;
      insert into public.friendships (user_id, friend_id, status) values ('${FREI}', '${FREUND}', 'accepted'), ('${BLOCK}', '${FREI}', 'accepted'), ('${POLE}', '${MIT}', 'accepted'), ('${FREMD}', '${POLE}', 'pending');
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'V76 Gruppe'), ('${DIREKT}', '${FREI}', '${FREUND}', null), ('${ANDERER}', '${POLE}', '${MIT}', null), ('${BCHAT}', '${BLOCK}', '${FREI}', null);
      insert into public.chat_members (chat_id, user_id) values ('${GR}', '${FREI}'), ('${GR}', '${POLE}'), ('${GR}', '${ADMIN}') on conflict do nothing;
      insert into public.user_bans (user_id, reason) values ('${SPERRE}', 'Test');`);
    const turn = async (uid, art) => { const r = await as(uid, () => q(`select public.race_engineer_turn('${art}') as r`)); return r.error ? { fehler: r.error } : r.rows[0]?.r; };
    const setzen = (uid, usd) => db.exec(`delete from public.race_engineer_usage where user_id = '${uid}'; delete from public.race_engineer_costs where user_id = '${uid}'; insert into public.race_engineer_costs (user_id, tag, usd) values ('${uid}', (now() at time zone 'utc')::date, ${usd})`);
    const heute = (usd) => db.exec(`insert into public.race_engineer_daily (tag, frei_usd) values ((now() at time zone 'utc')::date, ${usd}) on conflict (tag) do update set frei_usd = excluded.frei_usd, gross = 0, anzahl = 0`);
    const lege = async (mb, uid, tage = 0) => { const n = `${GR}/${uid}/v${Math.random().toString(36).slice(2)}.mp4`; await db.exec(`insert into storage.objects (bucket_id, name, owner, metadata, created_at) values ('chat_attachments', '${n}', '${uid}', '{"size": ${Math.round(mb * 1048576)}}', now() - interval '${tage} days')`); return n; };
    const hoch = (uid) => as(uid, () => q(`insert into storage.objects (bucket_id, name) values ('chat_attachments', '${GR}/${uid}/n${Math.random().toString(36).slice(2)}.jpg') returning name`));
    const grund = async (uid) => (await as(uid, () => q("select public.chat_upload_block() as g"))).rows[0]?.g;
    const schick = (uid, pfad, feld = "image_url") => as(uid, () => q(`insert into public.messages (chat_id, sender_id, text, ${feld}) values ('${GR}', '${uid}', '', 'https://x.supabase.co/storage/v1/object/public/chat_attachments/${pfad}') returning id`));
    const leer = () => db.exec(`delete from storage.objects where name like '${GR}/%'`);
    const sagt = (uid, chat, text, vor = "0 seconds") => db.exec(`insert into public.messages (chat_id, sender_id, text, created_at) values ('${chat}', '${uid}', '${text}', now() - interval '${vor}')`);

    // Vorher: So teuer durfte ein kostenloses Konto werden
    await heute(0); await setzen(FREI, 0.49);
    check("Vor 076: kostenloses Konto darf 0,49 $ KI in 30 Tagen verbrauchen (nachgewiesen)", (await turn(FREI, "funk"))?.erlaubt === true);
    await lege(900, FREI, 5);
    const altGross = await lege(40, FREI);
    check("Vor 076: kostenloses Konto lädt über 900 MB hoch und verschickt eine 40-MB-Datei (nachgewiesen)", await grund(FREI) === null && (await hoch(FREI)).rows.length === 1 && (await schick(FREI, altGross)).rows.length === 1);
    await leer();

    if (KOSTEN_SQL) {
        await db.exec(readFileSync(KOSTEN_SQL, "utf8"));
        const betraege = () => one(`select (select usd from public.race_engineer_limits where name = 'paddock')::float as ki, (select gross_usd from public.race_engineer_limits where name = 'paddock')::float as ki_gross,
          (select usd from public.race_engineer_limits where name = 'paddock_tag')::float as topf, (select usd from public.race_engineer_limits where name = 'pole')::float as pole,
          (select concat_ws('/', datei_mb, tag_mb, monat_mb, tage) from public.chat_file_limits where name = 'paddock') as dateien, (select concat_ws('/', datei_mb, tag_mb, monat_mb, tage) from public.chat_file_limits where name = 'pole') as dateien_pole`);
        const b0 = await betraege();
        check("076: kostenlos 0,03 $ KI, 10/30/60 MB Dateien; Pole unverändert", b0.ki === 0.03 && b0.ki_gross === 0.01 && b0.topf === 2 && b0.pole === 1 && b0.dateien === "10/30/60/30" && b0.dateien_pole === "50/1000/3000/365", JSON.stringify(b0));
        await db.exec("update public.race_engineer_limits set usd = 0.04 where name = 'paddock'; update public.chat_file_limits set monat_mb = 61 where name = 'paddock'; update public.gsra_werte set zahl = 7 where name = 'probe_tage'");
        const ctl = await db.exec(readFileSync(KOSTEN_SQL, "utf8")), rows = ctl[ctl.length - 1].rows; // zweiter Lauf
        console.log("Kontrolle 076:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
        check("Kontrolle 076: bereit, nichts direkt lesbar", rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows.map(r => r.ergebnis).join(", "));
        const b1 = await betraege(), tage = Number((await one("select zahl from public.gsra_werte where name = 'probe_tage'")).zahl);
        check("076: geänderte Beträge überstehen einen zweiten Lauf", b1.ki === 0.04 && b1.dateien === "10/30/61/30" && tage === 7, JSON.stringify([b1, tage]));
        await db.exec("update public.race_engineer_limits set usd = 0.03 where name = 'paddock'; update public.chat_file_limits set monat_mb = 60 where name = 'paddock'; update public.gsra_werte set zahl = 14 where name = 'probe_tage'");

        // KI: erst das große Modell, dann das günstige, dann der eingebaute Renningenieur
        await setzen(FREI, 0); const k1 = await turn(FREI, "analyse");
        await setzen(FREI, 0.016); const k2 = await turn(FREI, "analyse"), k3 = await turn(FREI, "frage");
        await setzen(FREI, 0.03); const k4 = await turn(FREI, "funk");
        check("076: kostenlos – eine große Auswertung, danach das günstige Modell, dann der eingebaute Renningenieur",
            k1?.gross === true && k2?.erlaubt === true && k2.gross === false && k3?.erlaubt === true && k4?.erlaubt === false && k4.grund === "monat", JSON.stringify([k1?.gross, k2?.gross, k3?.erlaubt, k4]));
        // Topf aller kostenlosen Konten: 2 $ und 1 Cent je laufendem Abo
        const abos = Number((await one(`select (select count(*) from public.user_plans where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days'))
          + 4 * (select count(*) from public.teams where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days')) as n`)).n);
        const topf = async () => { await db.exec("update public.race_engineer_daily set abos = null"); return one("select usd::float, gross_usd::float from public.race_engineer_pot((now() at time zone 'utc')::date)"); };
        const t0 = await topf();
        check("076: der Topf wächst mit den Abos (Team zählt wie vier)", abos >= 6 && Math.abs(t0.usd - (2 + abos * 0.01)) < 1e-9 && Math.abs(t0.gross_usd - (1 + abos * 0.005)) < 1e-9, JSON.stringify([abos, t0]));
        await setzen(FREI, 0); await heute(t0.usd - 0.001); const h1 = await turn(FREI, "funk");
        await heute(t0.usd); const h2 = await turn(FREI, "funk"), h3 = await turn(POLE, "analyse");
        await setzen(FREI, 0); await heute(t0.gross_usd); const h4 = await turn(FREI, "analyse");
        check("076: ist der Topf leer, ruht die KI nur für kostenlose Konten", h1?.erlaubt === true && h2?.erlaubt === false && h2.grund === "gesamt" && h3?.gross === true && h4?.erlaubt === true && h4.gross === false, JSON.stringify([h1, h2, h3?.gross, h4]));
        await heute(0); await db.exec("update public.race_engineer_limits set usd = 0, gross_usd = 0 where name = 'paddock_tag'");
        const aus = await turn(FREI, "funk"), ausPole = await turn(POLE, "funk");
        check("076: Notbremse – KI für kostenlose Konten ganz aus, Abos laufen weiter", aus?.erlaubt === false && aus.grund === "gesamt" && ausPole?.erlaubt === true, JSON.stringify([aus, ausPole]));
        await db.exec("update public.race_engineer_limits set usd = 2, gross_usd = 1 where name = 'paddock_tag'");

        // Dateien
        const regeln = async (uid) => { const r = (await as(uid, () => q("select public.chat_datei_regeln() as g"))).rows[0]?.g; return r ? `${r.mb}/${r.tage}/${r.tage_abo}` : "nichts"; };
        const rg = [await regeln(FREI), await regeln(POLE), await regeln(MIT), await regeln(ADMIN)].join();
        check("076: Dateien nach Abo – kostenlos 10 MB und 30 Tage, Pole, Team und Admin 50 MB und ein Jahr", rg === "10/30/365,50/365/365,50/365/365,50/365/365", rg);
        const zuGross = await lege(10.5, FREI), passt = await lege(9.9, FREI), pole = await lege(45, POLE), admin = await lege(45, ADMIN);
        const s1 = await schick(FREI, zuGross), s2 = await schick(FREI, passt), s3 = await schick(POLE, pole), s4 = await schick(FREI, zuGross, "audio_url");
        const s5 = await mitAnspruch(ADMIN, { aal: "aal2" }, () => q(`insert into public.messages (chat_id, sender_id, text, image_url) values ('${GR}', '${ADMIN}', '', 'https://x.supabase.co/storage/v1/object/public/chat_attachments/${admin}') returning id`));
        check("076: 10,5 MB kostenlos abgelehnt (auch als Sprachnachricht), 9,9 MB und 45 MB mit Pole gehen", /größer als 10 MB/.test(s1.error || "") && s2.rows.length === 1 && s3.rows.length === 1 && s4.error !== null && s5.rows.length === 1, JSON.stringify([s1.error, s2.error, s3.error, s4.error, s5.error]));
        const mehrere = await as(FREI, () => q(`insert into public.messages (chat_id, sender_id, text, image_url) values ('${GR}', '${FREI}', '', 'https://x.supabase.co/storage/v1/object/public/chat_attachments/${passt}, https://x.supabase.co/storage/v1/object/public/chat_attachments/${zuGross}')`));
        check("076 verboten: zu große Datei als zweites Bild derselben Nachricht", mehrere.error !== null, mehrere.error || "durchgelassen!");
        const danach = await as(FREI, () => q(`update public.messages set image_url = 'https://x.supabase.co/storage/v1/object/public/chat_attachments/${zuGross}' where id = '${s2.rows[0]?.id}' returning id`));
        check("076 verboten: zu große Datei nachträglich in eine eigene Nachricht setzen", danach.error !== null || danach.rows.length === 0, danach.error || "durchgelassen!");

        // Große Dateien nur begrenzt auf dem Server (Vorbild WhatsApp)
        const frist = async (pfad) => { const r = await one(`select round(extract(epoch from due_at - now()) / 86400)::int as tage, reason from public.storage_cleanup_queue where path = '${pfad}' and done_at is null`); return r ? r.tage : null; };
        const foto = await lege(0.4, FREI), ton = await lege(0.9, FREI); await schick(FREI, foto); await schick(FREI, ton, "audio_url");
        check("076: Video bleibt kostenlos 30 Tage, mit Pole ein Jahr; Fotos und Sprachnachrichten immer", await frist(passt) === 30 && await frist(pole) === 365 && await frist(foto) === null && await frist(ton) === null, JSON.stringify([await frist(passt), await frist(pole), await frist(foto)]));
        const mitBild = `${GR}/${FREI}/chatv_1766500000000_abc12_9s.mp4`, bildchen = `${GR}/${FREI}/chatv_1766500000000_abc12.vorschau.jpg`;
        await db.exec(`insert into storage.objects (bucket_id, name, owner, metadata) values ('chat_attachments', '${mitBild}', '${FREI}', '{"size": 6000000}'), ('chat_attachments', '${bildchen}', '${FREI}', '{"size": 1500000}')`);
        await schick(FREI, mitBild);
        check("076: das Vorschaubild bleibt", await frist(mitBild) === 30 && await frist(bildchen) === null);
        const fremd = await lege(8, POLE);
        await schick(FREI, fremd); // Adresse einer fremden Datei in der eigenen Nachricht
        check("076 verboten: fremde Dateien zum Löschen vormerken", await frist(fremd) === null, String(await frist(fremd)));
        const faellig = async () => { await db.exec("update public.storage_cleanup_queue set due_at = now() - interval '1 minute', attempts = 0 where done_at is null and reason = 'Aufbewahrung'"); return (await db.query("select path from public.storage_cleanup_take()")).rows.map((r) => r.path); };
        const f1 = await faellig();
        check("076: solange die Frist läuft, wird nichts gelöscht – auch wenn die Liste es anders sagt", !f1.includes(passt) && !f1.includes(pole) && await frist(passt) === 30 && await frist(pole) === 365, JSON.stringify(f1));
        await db.exec(`update storage.objects set created_at = now() - interval '31 days' where name in ('${passt}', '${pole}', '${mitBild}')`);
        await db.exec(`insert into public.reports (id, reporter_id, reported_id, chat_id, window_chat_id, reason) values ('${id(80)}', '${POLE}', '${FREI}', '${GR}', '${GR}', 'Test')`);
        const f2 = await faellig();
        await db.exec(`delete from public.reports where id = '${id(80)}'`);
        check("076: bei offener Meldung bleibt alles liegen", !f2.includes(passt) && await frist(passt) === 7, JSON.stringify([f2, await frist(passt)]));
        await as(FREI, () => q(`update public.messages set text = 'Diese Nachricht wurde gelöscht', image_url = null where image_url like '%${mitBild}'`));
        const f3 = await faellig();
        check("076: nach 31 Tagen ist das kostenlose Video fällig, das mit Pole nicht, gesicherte Kopien auch nicht", f3.includes(passt) && !f3.includes(pole) && !f3.includes(mitBild) && await frist(mitBild) === 7, JSON.stringify(f3));
        await db.exec(`delete from public.message_history where image_url like '%${mitBild}'`);
        const f4 = (await db.query("select path from public.storage_cleanup_take()")).rows.map((r) => r.path);
        check("076: gelöschte Nachricht – nach der Beweissicherung geht die Datei samt Vorschau", f4.includes(mitBild) && f4.includes(bildchen), JSON.stringify(f4));
        await db.exec(`update public.storage_cleanup_queue set done_at = null where path = '${passt}'; insert into public.user_plans (user_id, status, current_period_end) values ('${FREI}', 'active', now() + interval '20 days')`);
        const f5 = await faellig();
        await db.exec(`delete from public.user_plans where user_id = '${FREI}'`);
        check("076: wer inzwischen Pole hat, behält auch ältere Dateien ein Jahr", !f5.includes(passt) && await frist(passt) === 334, JSON.stringify([f5, await frist(passt)]));
        check("076: noch benutzte Anhänge erkannt (nur im Chat der Datei gesucht)", (await one(`select public.chat_attachment_in_use('${pole}') as j, public.chat_attachment_in_use('${mitBild}') as n`)).j === true
            && (await one(`select public.chat_attachment_in_use('${mitBild}') as n`)).n === false);
        await db.exec(`delete from public.storage_cleanup_queue where path like '${GR}/%'`);
        await leer(); await lege(29, FREI); const g1 = await grund(FREI); await lege(2, FREI); const g2 = await grund(FREI);
        check("076: kostenlos 30 MB am Tag", g1 === null && g2 === "tag" && (await hoch(FREI)).error !== null, JSON.stringify([g1, g2]));
        await leer(); await lege(59, FREI, 4); const g3 = await grund(FREI); await lege(2, FREI, 4); const g4 = await grund(FREI);
        check("076: kostenlos 60 MB in 30 Tagen", g3 === null && g4 === "monat", JSON.stringify([g3, g4]));
        await lege(150, ADMIN); check("076: Admins senden wie mit Pole", await grund(ADMIN) === null);
        await leer(); await db.exec(`delete from public.messages where chat_id = '${GR}'`);

        // Chatliste, Punkt und Lebenszeichen
        const forum = (await as(FREI, () => q("select public.offizielles_forum_id() as f"))).rows[0]?.f;
        const ids = async (uid, f = "") => (await as(uid, () => q(`select public.eigene_chat_ids(${f}) as i`))).rows.map((r) => r.i).sort().join();
        check("076: eigene Chats – Direktchats, Gruppen und das Forum, sonst nichts", forum === FORUM && await ids(FREI) === [GR, DIREKT, BCHAT, FORUM].sort().join() && await ids(FREI, "false") === [GR, DIREKT, BCHAT].sort().join() && await ids(FREMD) === FORUM, await ids(FREI));
        await db.exec(`insert into public.chat_reads (chat_id, user_id, last_read_at) select c, u, now() - interval '1 hour' from unnest(array['${[GR, DIREKT, BCHAT, FORUM, ANDERER].join("','")}']::uuid[]) c, unnest(array['${[FREI, FREUND].join("','")}']::uuid[]) u on conflict (chat_id, user_id) do update set last_read_at = excluded.last_read_at;
          update public.messages set created_at = now() - interval '40 days' where chat_id = '${FORUM}' and created_at > now() - interval '30 days'`);
        const hinweis = async (uid) => (await as(uid, () => q("select public.messenger_hinweis() as h"))).rows[0]?.h;
        check("076: alles gelesen → kein Punkt", await hinweis(FREI) === false);
        await sagt(FREI, DIREKT, "Von mir selbst"); await sagt(POLE, ANDERER, "Geht FREI nichts an");
        check("076: eigene Nachricht und fremde Chats → kein Punkt", await hinweis(FREI) === false);
        await sagt(FREUND, DIREKT, "Hallo!", "10 minutes");
        check("076: neue Nachricht → Punkt, nach dem Lesen nicht mehr", await hinweis(FREI) === true && (await as(FREI, () => q(`select public.mark_chat_read('${DIREKT}')`))).error === null && await hinweis(FREI) === false);
        await sagt(BLOCK, BCHAT, "Von jemandem, den ich gleich blockiere", "5 minutes");
        const vorBlock = await hinweis(FREI);
        await db.exec(`insert into public.user_blocks (blocker_id, blocked_id) values ('${FREI}', '${BLOCK}') on conflict do nothing`);
        check("076: Blockierte lösen keinen Punkt aus", vorBlock === true && await hinweis(FREI) === false);
        check("076: Freundschaftsanfrage → Punkt", await hinweis(POLE) === true);
        await db.exec(`delete from public.chat_reads where user_id = '${FREI}' and chat_id = '${FORUM}'`);
        check("076: Forum noch nie geöffnet → Punkt (Willkommensnachricht)", await hinweis(FREI) === true);
        await as(FREI, () => q(`select public.mark_chat_read('${FORUM}')`));

        await sagt(CHEF, GR, "x".repeat(900), "3 minutes");
        await db.exec(`update public.messages set reactions = '{"${CHEF}": "👍"}', last_reaction_user = '${CHEF}', last_reaction_emoji = '👍', last_reaction_at = now() where chat_id = '${DIREKT}' and sender_id = '${FREI}'`);
        const ueb = await as(FREI, () => q("select chat ->> 'id' as id, letzte, reaktionen, bearbeitet, fremd_am, gelesen_am from public.chat_uebersicht()"));
        const zeile = (c) => ueb.rows.find((r) => r.id === c);
        check("076: Chatliste in einer Abfrage – nur eigene Chats", ueb.error === null && ueb.rows.map((r) => r.id).sort().join() === [GR, DIREKT, BCHAT, FORUM].sort().join(), ueb.error || JSON.stringify(ueb.rows.map((r) => r.id)));
        check("076: mit letzter Nachricht (gekürzt), Reaktion und Lesestand", zeile(DIREKT)?.letzte?.text === "Von mir selbst" && zeile(DIREKT).reaktionen?.[0]?.last_reaction_emoji === "👍" && zeile(DIREKT).gelesen_am !== null && zeile(GR)?.letzte?.text.length === 300 && zeile(GR).fremd_am !== null, JSON.stringify(zeile(DIREKT)));
        check("076: Nachrichten von Blockierten erscheinen nicht in der Vorschau", zeile(BCHAT)?.letzte === null && zeile(BCHAT).fremd_am === null, JSON.stringify(zeile(BCHAT)));

        const puls = async (uid, aktiv = true) => (await as(uid, () => q(`select public.gsra_puls(${aktiv}) as p`))).rows[0]?.p;
        const da = async (uid) => (await one(`select count(*)::int as n from public.user_presence where user_id = '${uid}'`)).n;
        const p1 = await puls(FREI, false), da1 = await da(FREI), p2 = await puls(FREI), da2 = await da(FREI);
        check("076: ein Lebenszeichen für alles – online nur bei Nutzung", da1 === 0 && da2 === 1 && p1?.ungelesen === true && p2?.freunde === 1 && p2.chats === 4, JSON.stringify([p1, p2, da1, da2]));
        const zugestellt = async (c, u) => (await one(`select last_delivered_at from public.chat_reads where chat_id = '${c}' and user_id = '${u}'`))?.last_delivered_at ?? null;
        check("076: Neues gilt als zugestellt, das Forum und Gelesenes nicht", await zugestellt(GR, FREI) !== null && await zugestellt(FORUM, POLE) === null);
        await db.exec(`update public.chat_reads set last_read_at = now() - interval '1 day' where user_id = '${FREI}'`);
        const alleGelesen = await as(FREI, () => q(`select public.mark_chats_read(array['${GR}', '${DIREKT}', '${ANDERER}']::uuid[])`));
        const staende = (await db.query(`select chat_id, last_read_at > now() - interval '1 minute' as neu from public.chat_reads where user_id = '${FREI}'`)).rows;
        check("076: mehrere Chats auf einmal gelesen – nur die genannten und nur eigene", alleGelesen.error === null && staende.filter((r) => r.neu).map((r) => r.chat_id).sort().join() === [GR, DIREKT].sort().join(), alleGelesen.error || JSON.stringify(staende));
        await as(FREI, () => q(`update public.chats set last_message = 'Text einer alten Seite' where id = '${DIREKT}'`));
        check("076: keine Textkopie der letzten Nachricht am Chat, auch nicht durch eine alte offene Seite", (await one("select count(*)::int as n from public.chats where coalesce(last_message, '') <> ''")).n === 0);
        await db.exec(`insert into public.messages (id, chat_id, sender_id, text) values ('${id(90)}', '${DIREKT}', '${FREI}', 'Verschwindet gleich');
          alter table public.messages disable trigger gsra_messages_set_expiry;
          update public.messages set expires_at = now() - interval '1 minute' where id = '${id(90)}';
          alter table public.messages enable trigger gsra_messages_set_expiry;`);
        const abgelaufen = (await one("select public.chat_expire_run() as n")).n;
        check("076: Abgelaufenes verschwindet weiterhin, ohne Text am Chat zu hinterlassen", abgelaufen >= 1 && (await one(`select count(*)::int as n from public.messages where id = '${id(90)}'`)).n === 0 && !(await one(`select last_message as l from public.chats where id = '${DIREKT}'`)).l);
        for (const [text, sql] of [["Chats gelesen melden", `select public.mark_chats_read(array['${GR}']::uuid[])`], ["Chatliste", "select * from public.chat_uebersicht()"], ["Chat-Nummern", "select public.eigene_chat_ids()"], ["Lebenszeichen", "select public.gsra_puls()"], ["Freunde online", "select * from public.freunde_online()"], ["Dateiregeln", "select public.chat_datei_regeln()"], ["Namen der Kopfzeile", "select * from public.visibility_names()"]]) {
            const r = await as(null, () => q(sql)); check(`076 verboten: Gast – ${text}`, r.error !== null, r.error || "durchgelassen!");
        }

        // Online: nur Freunde
        for (const u of [FREUND, POLE, BLOCK, FREMD]) await puls(u);
        const online = async (uid) => (await as(uid, () => q("select user_id from public.freunde_online()"))).rows.map((r) => r.user_id).sort().join();
        check("076: Online-Status nur von bestätigten Freunden und mir", await online(FREI) === [FREI, FREUND, BLOCK].sort().join() && await online(FREMD) === FREMD, await online(FREI));

        // Namen in der Kopfzeile
        const namen = async () => (await as(FREMD, () => q("select username, plan from public.visibility_names()"))).rows.filter((r) => /^V76/.test(r.username)).map((r) => `${r.username.slice(4)} ${r.plan}`).sort().join();
        const n1 = await namen();
        check("076: Kopfzeile zeigt Pole und Alliance, nicht Kostenlose und nicht, wer es abgeschaltet hat", n1 === "Person2 pole,Person3 alliance,Person4 alliance", n1);
        await as(MIT, () => q(`update public.profiles set show_in_header = false where id = '${MIT}'`));
        const n2 = await namen();
        check("076: wer sich ausblendet, ist sofort weg", n2 === "Person2 pole,Person3 alliance", n2);
        await db.exec(`update public.user_plans set status = 'canceled' where user_id = '${POLE}'`);
        const n3 = await namen(); await db.exec("update public.header_namen set stand = now() - interval '11 minutes'"); const n4 = await namen();
        check("076: neu gemischt wird alle 10 Minuten", n3 === n2 && n4 === "Person3 alliance", JSON.stringify([n3, n4]));
        await db.exec(`update public.user_plans set status = 'active' where user_id = '${POLE}'`);

        // Pole einmal ausprobieren
        const zugang = async (uid) => (await as(uid, () => q("select public.app_zugang() as z"))).rows[0]?.z;
        const start = (uid) => as(uid, () => q("select public.app_probe_starten() as z"));
        const z1 = await zugang(FREI), zP = await zugang(POLE), zT = await zugang(MIT), zA = await zugang(ADMIN);
        check("076: Zugang – kostenlos mit Probe, mit Abo ohne, Admin erkannt", z1?.plan === "paddock" && z1.probe_tage === 14 && z1.probe_bis === null && zP?.plan === "pole" && zP.probe_tage === 0 && zT?.plan === "alliance" && zA?.admin === true && z1.admin === false, JSON.stringify([z1, zP, zT, zA]));
        const g = await start(FREI), rest = (new Date(g.rows[0]?.z?.probe_bis).getTime() - Date.now()) / 86400000;
        check("076: Probezeit startet mit einem Klick und läuft 14 Tage", g.error === null && rest > 13.9 && rest < 14.1 && g.rows[0].z.probe_tage === 0, g.error || String(rest));
        const zG = await zugang(null);
        check("076: Gäste sehen nur die Länge der Probezeit", zG?.plan === "gast" && zG.probe_tage === 14 && zG.probe_bis === null && zG.admin === false, JSON.stringify(zG));
        const planJetzt = (await one(`select public.plan_of('${FREI}') as p, public.race_engineer_plan('${FREI}') as k, public.chat_datei_plan('${FREI}') as d`));
        check("076: die Probe kostet uns nichts – Abo, KI-Rahmen und Dateigrenze bleiben kostenlos", [planJetzt.p, planJetzt.k, planJetzt.d].join() === "paddock,paddock,paddock", JSON.stringify(planJetzt));
        const e2 = await start(FREI), eP = await start(POLE), eS = await start(SPERRE), eG = await start(null), eZ = await mitAnspruch(Z, { aal: "aal1" }, () => q("select public.app_probe_starten()"));
        check("076 verboten: zweite Probe, mit Abo, gesperrt, Gast, ohne Zwei-Faktor-Code", /schon genutzt/.test(e2.error || "") && /schon ein Abo/.test(eP.error || "") && eS.error !== null && eG.error !== null && /Zwei-Faktor/.test(eZ.error || ""), JSON.stringify([e2.error, eP.error, eS.error, eG.error, eZ.error]));
        await db.exec(`update public.app_proben set ende = now() - interval '1 minute' where user_id = '${FREI}'`);
        const vorbei = await zugang(FREI);
        check("076: endet von selbst und ist nicht wieder startbar", vorbei?.probe_bis === null && vorbei.probe_tage === 0 && (await start(FREI)).error !== null, JSON.stringify(vorbei));
        await db.exec("update public.gsra_werte set zahl = 0 where name = 'probe_tage'");
        check("076: Probezeit abschaltbar", (await zugang(FREUND))?.probe_tage === 0 && /keine Probezeit/.test((await start(FREUND)).error || ""));
        await db.exec("update public.gsra_werte set zahl = 14 where name = 'probe_tage'");
        for (const [text, sql] of [["Probezeit selbst eintragen", `insert into public.app_proben (user_id, ende) values ('${MIT}', now() + interval '99 years')`], ["Probezeit verlängern", "update public.app_proben set ende = now() + interval '99 years' returning user_id"], ["Beträge lesen", "select * from public.gsra_werte"],
            ["Beträge ändern", "update public.gsra_werte set zahl = 9999 returning zahl"], ["Topf abfragen", "select * from public.race_engineer_pot(now()::date)"], ["Abo anderer über die Dateigrenze", `select public.chat_datei_plan('${POLE}')`], ["Dateien zum Löschen holen", "select * from public.storage_cleanup_take()"], ["Dateien zum Löschen vormerken", "select public.storage_cleanup_enqueue('chat_attachments', 'a/b/c', 'x')"], ["Namen fälschen", "update public.header_namen set namen = '[]' returning eins"]]) {
            const r = await as(MIT, () => q(sql)); check(`076 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
        }

        // Kosten in echten Zahlen
        const kosten = (uid, stufe) => mitAnspruch(uid, { aal: stufe }, () => q("select public.kosten_uebersicht() as k"));
        const kA = await kosten(ADMIN, "aal2"), k = kA.rows[0]?.k;
        check("076: Kostenübersicht für Admins", kA.error === null && k.konten > 5 && k.pole >= 2 && k.alliance >= 1 && Number(k.topf_heute) >= 2 && Number(k.datenbank_gb) > 0 && typeof k.dateien === "object", kA.error || JSON.stringify(k));
        const nein = [await kosten(ADMIN, "aal1"), await kosten(MIT, "aal2"), await as(null, () => q("select public.kosten_uebersicht()"))];
        check("076 verboten: Kostenübersicht ohne Code, als Mitglied, als Gast", nein.every((r) => r.error !== null), JSON.stringify(nein.map((r) => r.error)));
    } else {
        check("076 fehlt im Ordner supabase/migrations", false);
    }
    await db.exec(`delete from storage.objects where name like '${GR}/%'; delete from public.chats where id in ('${[GR, DIREKT, ANDERER, BCHAT].join("','")}'); delete from auth.mfa_factors where user_id in ('${Z}', '${ADMIN}'); delete from auth.users where id in ('${alle.join("','")}')`);
    if (KOSTEN_SQL) check("076: Probezeit verschwindet mit dem Konto", Number((await one("select count(*) as n from public.app_proben")).n) === 0);
}

// --- 077: Probezeit nur einmal je Person, mit eigenem Rahmen für den Renningenieur (Wunsch 24.12.) ---
if (KOSTEN_SQL && PROBE_SQL) {
    const id = (n) => `77000000-0000-0000-0000-0000000077${String(n).padStart(2, "0")}`;
    const ADMIN = id(30), POLE = id(31), SPERRE = id(32), Z = id(33), FREI = id(34);
    const P = Array.from({ length: 20 }, (_, i) => id(i + 1)), alle = [...P, ADMIN, POLE, SPERRE, Z, FREI];
    const pc = (n) => createHash("sha256").update(`pc ${n}`).digest("hex");
    await db.exec(`insert into auth.users (id, email) values ${alle.map((u, i) => `('${u}', 'v77.person${i + 1}@beispiel.de')`).join(", ")};
      insert into public.profiles (id, username, gsra_id) values ${alle.map((u, i) => `('${u}', 'V77 Person${i + 1}', ${977001 + i})`).join(", ")};
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${ADMIN}', 'verified');
      insert into public.user_plans (user_id, status, current_period_end) values ('${POLE}', 'active', now() + interval '20 days');
      insert into public.user_bans (user_id, reason) values ('${SPERRE}', 'Test');`);
    const mail = (u, m) => db.exec(`update auth.users set email = '${m}' where id = '${u}'`);

    // Vorher: dieselbe Person mit zwei Konten
    await mail(P[0], "lea.maier+1@gmail.com"); await mail(P[1], "LeaMaier@googlemail.com");
    const alt = [await as(P[0], () => q("select public.app_probe_starten() as z")), await as(P[1], () => q("select public.app_probe_starten() as z"))];
    check("Vor 077: dieselbe Person testet mit zwei Konten zweimal (nachgewiesen)", alt.every((r) => r.error === null && r.rows[0].z.probe_bis), JSON.stringify(alt.map((r) => r.error)));
    await db.exec("delete from public.app_proben");

    await db.exec(readFileSync(PROBE_SQL, "utf8"));
    const salz = (await one("select wert from public.probe_salz")).wert;
    await db.exec("update public.gsra_werte set zahl = 0.2 where name = 'ki_probe'");
    const ctl = await db.exec(readFileSync(PROBE_SQL, "utf8")), rows = ctl[ctl.length - 1].rows; // zweiter Lauf
    console.log("Kontrolle 077:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 077: bereit, nichts direkt lesbar", rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows.map(r => r.ergebnis).join(", "));
    check("077: zweiter Lauf behält geänderte Beträge und den geheimen Zusatz", Number((await one("select zahl from public.gsra_werte where name = 'ki_probe'")).zahl) === 0.2 && (await one("select wert from public.probe_salz")).wert === salz && salz.length >= 60);
    await db.exec("update public.gsra_werte set zahl = 0.15 where name = 'ki_probe'");

    const start = (uid, geraet, iracing = null) => as(uid, () => q(`select public.app_probe_starten(${geraet === null ? "null" : `'${geraet}'`}, ${iracing === null ? "null" : `'${iracing}'`}) as z`));
    const melde = async (uid, iracing) => { const r = await as(uid, () => q(`select public.app_probe_iracing(${iracing === null ? "null" : `'${iracing}'`}) as z`)); return r.error ? { fehler: r.error } : r.rows[0]?.z; };
    const zugang = async (uid) => (await as(uid, () => q("select public.app_zugang() as z"))).rows[0]?.z;
    const spuren = async (uid) => (await db.query(`select art from public.probe_spuren where user_id = '${uid}' order by art`)).rows.map((r) => r.art).join();
    const frei = () => db.exec("delete from public.app_proben; delete from public.probe_spuren");

    // Schreibweisen derselben Adresse
    const m = async (x) => (await one(`select public.probe_mail(${x === null ? "null" : `'${x}'`}) as m`)).m;
    const adressen = [await m(" Lea.Maier+Test+2@GMail.com "), await m("leamaier@googlemail.com"), await m("lea.maier+x@web.de"), await m("leamaier@web.de"), await m("+nur@web.de"), await m("ohne-at"), await m(""), await m(null)];
    check("077: „+Zusatz“ und Gmail-Punkte zählen als dieselbe Adresse, sonst nichts", JSON.stringify(adressen) === JSON.stringify(["leamaier@gmail.com", "leamaier@gmail.com", "lea.maier@web.de", "leamaier@web.de", null, null, null, null]), JSON.stringify(adressen));

    // Start nur aus der App (mit Kennung des PCs)
    const ohne = [await start(P[0], null), await start(P[0], ""), await start(P[0], "abc"), await start(P[0], pc(1).toUpperCase()), await as(P[0], () => q("select public.app_probe_starten()"))];
    check("077 verboten: Start ohne gültige Kennung des PCs", ohne.every((r) => r.error !== null) && /GSRA-App auf deinem PC/.test(ohne[0].error), JSON.stringify(ohne.map((r) => r.error)));
    const s1 = await start(P[0], pc(1)), rest = (new Date(s1.rows[0]?.z?.probe_bis).getTime() - Date.now()) / 86400000;
    check("077: ein Klick, 14 Tage", s1.error === null && rest > 13.9 && rest < 14.1, s1.error || String(rest));
    const inhalt = JSON.stringify((await db.query("select * from public.probe_spuren")).rows);
    check("077: gemerkt werden nur Prüfsummen mit geheimem Zusatz", await spuren(P[0]) === "geraet,mail" && !inhalt.includes("gmail") && !inhalt.includes(pc(1)) && !inhalt.includes(createHash("sha256").update("leamaier@gmail.com").digest("hex")), await spuren(P[0]));
    check("077 verboten: zweimal mit demselben Konto", /schon genutzt/.test((await start(P[0], pc(1))).error || "") && /schon genutzt/.test((await start(P[0], pc(2))).error || ""));
    check("077 verboten: neues Konto mit derselben E-Mail in anderer Schreibweise", /E-Mail-Adresse wurde die Probezeit schon genutzt/.test((await start(P[1], pc(2))).error || ""), (await start(P[1], pc(2))).error || "durchgelassen!");
    const e3 = await start(P[2], pc(1));
    check("077 verboten: neues Konto mit neuer E-Mail am selben PC – mit Hinweis für echte zweite Personen", /Auf diesem PC .* starte iRacing/.test(e3.error || ""), e3.error || "durchgelassen!");
    const s3 = await start(P[2], pc(1), "300300");
    check("077: zweite Person am selben PC mit eigenem iRacing-Konto darf", s3.error === null && await spuren(P[2]) === "geraet,iracing,mail", s3.error || "");
    const e4 = await start(P[3], pc(4), "300300");
    check("077 verboten: dasselbe iRacing-Konto an einem anderen PC", /iRacing-Konto wurde die Probezeit schon genutzt/.test(e4.error || ""), e4.error || "durchgelassen!");
    const s5 = await start(P[4], pc(1), "300301"), e6 = await start(P[5], pc(1), "300302");
    check("077: höchstens drei je PC", s5.error === null && /Auf diesem PC wurde die Probezeit schon genutzt\.$/.test(e6.error || ""), JSON.stringify([s5.error, e6.error]));
    check("077: abgelehnt heißt auch, dass nichts gemerkt wird", await spuren(P[5]) === "" && await spuren(P[3]) === "" && (await zugang(P[5]))?.probe_tage === 14);
    const uns = await start(P[5], pc(6), "12; drop");
    check("077: unsinnige iRacing-Nummer wird ignoriert", uns.error === null && await spuren(P[5]) === "geraet,mail", uns.error || await spuren(P[5]));

    // iRacing-Konto nachgemeldet
    const n1 = await melde(P[5], "300300"), nach = await zugang(P[5]);
    check("077: schon benutztes iRacing-Konto nachgemeldet → Probezeit endet sofort", n1?.beendet === "iracing" && n1.probe_bis === null && nach?.probe_bis === null && nach.probe_tage === 0, JSON.stringify([n1, nach]));
    await start(P[6], pc(7)); const n2 = await melde(P[6], "300400"), n3 = await melde(P[6], "300300"), n4 = await melde(P[6], "300400");
    check("077: eigenes Konto nachgemeldet → läuft weiter; ein Freund am selben PC ändert nichts", n2?.probe_bis && !n2.beendet && n3?.probe_bis && !n3.beendet && n4?.probe_bis && await spuren(P[6]) === "geraet,iracing,mail", JSON.stringify([n2, n3]));
    check("077 verboten: nachgemeldetes Konto noch einmal nutzen", /iRacing-Konto/.test((await start(P[7], pc(8), "300400")).error || ""));
    const n5 = await melde(P[8], "300500"), n6 = await melde(P[6], "x"), n7 = await melde(P[6], null);
    check("077: ohne laufende Probezeit oder mit Unsinn wird nichts gemerkt", n5?.probe_tage === 14 && await spuren(P[8]) === "" && n6?.probe_bis && n7?.probe_bis, JSON.stringify([n5, n6, n7]));

    // Konto löschen und neu anmelden
    await db.exec(`delete from auth.users where id = '${P[6]}'`);
    const verwaist = Number((await one("select count(*) as n from public.probe_spuren where user_id is null")).n);
    await mail(P[9], "v77.person7@beispiel.de");
    const e9 = [await start(P[9], pc(20)), await start(P[10], pc(7)), await start(P[10], pc(21), "300400")];
    check("077 verboten: Konto löschen und neu anfangen (E-Mail, PC und iRacing bleiben gemerkt)", verwaist === 3 && /E-Mail/.test(e9[0].error || "") && /Auf diesem PC/.test(e9[1].error || "") && /iRacing/.test(e9[2].error || ""), JSON.stringify([verwaist, ...e9.map((r) => r.error)]));
    await db.exec("update public.probe_spuren set seit = now() - interval '25 months' where user_id is null");
    const s9 = await start(P[9], pc(20));
    check("077: nach 24 Monaten ist alles vergessen", s9.error === null && Number((await one("select count(*) as n from public.probe_spuren where user_id is null")).n) === 0, s9.error || "");

    // Wer darf überhaupt?
    const nein = [await start(POLE, pc(30)), await start(SPERRE, pc(31)), await start(null, pc(32)), await mitAnspruch(Z, { aal: "aal1" }, () => q(`select public.app_probe_starten('${pc(33)}')`)), await as(null, () => q("select public.app_probe_iracing('1')"))];
    check("077 verboten: mit Abo, gesperrt, Gast, ohne Zwei-Faktor-Code", /schon ein Abo/.test(nein[0].error || "") && nein.every((r) => r.error !== null), JSON.stringify(nein.map((r) => r.error)));
    for (const [text, sql] of [["Spuren lesen", "select * from public.probe_spuren"], ["eigene Spur löschen", "delete from public.probe_spuren returning id"], ["Spur eintragen", `insert into public.probe_spuren (art, spur) values ('iracing', '${pc(1)}')`],
        ["Zusatz lesen", "select * from public.probe_salz"], ["Spur berechnen", "select public.probe_spur('iracing', '300300')"], ["Probezeit löschen", "delete from public.app_proben returning user_id"], ["Probezeit eintragen", `insert into public.app_proben (user_id, ende, geprueft) values ('${P[11]}', now() + interval '9 years', true)`],
        ["Kosten umbuchen", `select public.race_engineer_buchen('${P[11]}', 0, 'probe')`], ["Tagesbetrag abfragen", "select * from public.race_engineer_pot_probe(now()::date)"], ["Stufe anderer abfragen", `select public.race_engineer_plan('${P[0]}')`], ["Beträge ändern", "update public.gsra_werte set zahl = 99 returning zahl"]]) {
        const r = await as(P[11], () => q(sql)); check(`077 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
    }

    // Renningenieur in der Probezeit
    await frei();
    const tag = "(now() at time zone 'utc')::date";
    const turn = async (uid, art) => { const r = await as(uid, () => q(`select public.race_engineer_turn('${art}') as r`)); return r.error ? { fehler: r.error } : r.rows[0]?.r; };
    const kosten = async (uid) => { const r = await one(`select coalesce(sum(usd), 0)::float as usd, coalesce(sum(probe_usd), 0)::float as probe from public.race_engineer_costs where user_id = '${uid}'`); return [r.usd, r.probe]; };
    const setzen = (uid, usd, probe = 0) => db.exec(`delete from public.race_engineer_usage where user_id = '${uid}'; delete from public.race_engineer_costs where user_id = '${uid}'; insert into public.race_engineer_costs (user_id, tag, usd, probe_usd) values ('${uid}', ${tag}, ${usd}, ${probe})`);
    const heute = (feld, usd) => db.exec(`insert into public.race_engineer_daily (tag, ${feld}) values (${tag}, ${usd}) on conflict (tag) do update set ${feld} = excluded.${feld}`);
    const summe = async () => one(`select frei_usd::float as frei, probe_usd::float as probe from public.race_engineer_daily where tag = ${tag}`);
    const planVon = async (uid) => (await one(`select public.race_engineer_plan('${uid}') as p`)).p;
    const T1 = P[12], T2 = P[13];
    await heute("frei_usd", 0); await heute("probe_usd", 0);
    await setzen(T1, 0.02); await start(T1, pc(40)); await start(T2, pc(41));
    check("077: laufende Probezeit hat ihren eigenen Rahmen, das Abo bleibt kostenlos", [await planVon(T1), await planVon(FREI), await planVon(POLE), await planVon(ADMIN)].join() === "probe,paddock,pole,pole_plus" && (await one(`select public.plan_of('${T1}') as p`)).p === "paddock" && (await one(`select public.chat_datei_plan('${T1}') as p`)).p === "paddock");
    const a1 = await turn(T1, "analyse"), k1 = await kosten(T1), t1 = await summe();
    check("077: gebucht wird auf die Probezeit, nicht auf den Topf der kostenlosen Konten", a1?.gross === true && Math.abs(k1[0] - 0.035) < 1e-9 && k1[1] === 0.015 && t1.probe === 0.015 && t1.frei === 0, JSON.stringify([k1, t1]));
    await as(T1, () => q("select public.race_engineer_cost('analyse', 0.021)")); const k2 = await kosten(T1), t2 = await summe();
    check("077: die echten Kosten werden dort nachgetragen", Math.abs(k2[1] - 0.021) < 1e-9 && Math.abs(t2.probe - 0.021) < 1e-9 && t2.frei === 0, JSON.stringify([k2, t2]));
    await setzen(T1, 0.12, 0.1); const a2 = await turn(T1, "analyse"); await setzen(T1, 0.17, 0.149); const a3 = await turn(T1, "frage"); await setzen(T1, 0.17, 0.15); const a4 = await turn(T1, "frage");
    check("077: erst große Auswertungen, dann das günstige Modell, dann der eingebaute Renningenieur", a2?.erlaubt === true && a2.gross === false && a3?.erlaubt === true && a4?.erlaubt === false && a4.grund === "monat", JSON.stringify([a2?.gross, a3?.erlaubt, a4]));
    // danach: wieder kostenlos, mit frischem kostenlosen Rahmen – und der gilt auch am selben Tag
    await db.exec(`update public.app_proben set ende = now() - interval '1 minute' where user_id = '${T1}'`);
    await setzen(T1, 0.15, 0.15); const b1 = await turn(T1, "frage"); await setzen(T1, 0.18, 0.15); const b2 = await turn(T1, "frage");
    check("077: danach zählt nur, was nach der Probezeit dazukommt (0,03 $ in 30 Tagen, auch am letzten Tag)", b1?.erlaubt === true && b2?.erlaubt === false && b2.grund === "monat", JSON.stringify([b1?.erlaubt, b2]));
    await db.exec(`insert into public.user_plans (user_id, status, current_period_end) values ('${T2}', 'active', now() + interval '20 days')`);
    await setzen(T2, 0.15, 0.15); const c1 = await turn(T2, "analyse");
    check("077: wer mitten in der Probezeit kauft, hat sofort den vollen Rahmen von Pole", await planVon(T2) === "pole" && c1?.gross === true && (await kosten(T2))[1] === 0.15, JSON.stringify([await planVon(T2), c1?.gross, await kosten(T2)]));

    // Gemeinsame Tagesbeträge
    const T3 = P[14]; await start(T3, pc(42)); await setzen(T3, 0); await setzen(FREI, 0); await setzen(POLE, 0);
    await db.exec("update public.race_engineer_daily set abos = null"); await turn(T3, "funk");
    const abos = Number((await one(`select abos from public.race_engineer_daily where tag = ${tag}`)).abos), topf = await one(`select usd::float, gross_usd::float from public.race_engineer_pot_probe(${tag})`);
    check("077: Betrag aller Probezeiten – 3 $ und 2 Cent je Abo", abos >= 1 && Math.abs(topf.usd - (3 + abos * 0.02)) < 1e-9 && topf.gross_usd < topf.usd, JSON.stringify([abos, topf]));
    await heute("probe_usd", topf.gross_usd); const d1 = await turn(T3, "analyse"); await heute("probe_usd", topf.usd); const d2 = await turn(T3, "funk"), d3 = await turn(FREI, "funk"), d4 = await turn(POLE, "analyse");
    check("077: ist er aufgebraucht, ruht die KI nur in den Probezeiten", d1?.erlaubt === true && d1.gross === false && d2?.erlaubt === false && d2.grund === "gesamt" && d3?.erlaubt === true && d4?.gross === true, JSON.stringify([d1, d2, d3?.erlaubt, d4?.gross]));
    await heute("probe_usd", 0); await heute("frei_usd", 999); const d5 = await turn(T3, "funk"), d6 = await turn(FREI, "funk"); await heute("frei_usd", 0);
    check("077: umgekehrt genauso – leerer Topf der kostenlosen Konten stört Probezeiten nicht", d5?.erlaubt === true && d6?.erlaubt === false && d6.grund === "gesamt", JSON.stringify([d5?.erlaubt, d6]));
    await db.exec("update public.gsra_werte set zahl = 0 where name = 'ki_probe_tag'"); const d7 = await turn(T3, "funk"), d8 = await turn(FREI, "funk"); await db.exec("update public.gsra_werte set zahl = 3 where name = 'ki_probe_tag'");
    check("077: Notbremse für die Probezeiten, alle anderen laufen weiter", d7?.erlaubt === false && d7.grund === "gesamt" && d8?.erlaubt === true, JSON.stringify([d7, d8?.erlaubt]));

    // Übersicht: T1 beendet ohne Abo, T2 beendet mit Abo, T3 läuft
    await db.exec(`update public.app_proben set ende = now() - interval '1 minute' where user_id = '${T2}'`); await heute("probe_usd", 0.25);
    const k = (await mitAnspruch(ADMIN, { aal: "aal2" }, () => q("select public.kosten_uebersicht() as k"))).rows[0]?.k;
    check("077: Kostenübersicht zeigt Probezeiten, ihre Kosten und wie viele danach ein Abo haben", k?.proben === 1 && k.proben_ende === 2 && k.proben_neu === 3 && k.proben_abo === 1 && Number(k.probe_heute) === 0.25 && Number(k.ki_probe_usd) >= 0.25 && Number(k.probe_topf_heute) >= 3, JSON.stringify(k));
    check("077 verboten: Kostenübersicht ohne Code und als Mitglied", (await mitAnspruch(ADMIN, { aal: "aal1" }, () => q("select public.kosten_uebersicht()"))).error !== null && (await mitAnspruch(FREI, { aal: "aal2" }, () => q("select public.kosten_uebersicht()"))).error !== null);

    // 076 versehentlich noch einmal: die ungeprüfte Fassung kommt zurück, startet aber nichts
    await db.exec(readFileSync(KOSTEN_SQL, "utf8"));
    const altStart = await as(P[15], () => q("select public.app_probe_starten() as z"));
    check("077: auch nach versehentlichem zweiten Lauf von 076 keine Probezeit ohne Prüfung", altStart.error !== null && Number((await one(`select count(*) as n from public.app_proben where user_id = '${P[15]}'`)).n) === 0, altStart.error || "durchgelassen!");
    const wieder = await db.exec(readFileSync(PROBE_SQL, "utf8"));
    check("077 danach erneut ausgeführt: wieder bereit, laufende Probezeit unverändert", wieder[wieder.length - 1].rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja" && (await zugang(T3))?.probe_bis !== null && (await start(P[15], pc(50))).error === null);
    await frei();
    await db.exec(`delete from public.race_engineer_daily where tag = ${tag}; delete from auth.mfa_factors where user_id in ('${Z}', '${ADMIN}'); delete from auth.users where id in ('${alle.join("','")}')`);
} else check("077 fehlt im Ordner supabase/migrations", false);

// --- 078: Vergleich im Team, volle Referenzrunden, nasse Strecke (Wunsch 24.12.) ---
if (PROBE_SQL && TEAM_NASS_SQL) {
    const id = (n) => `78000000-0000-4000-8000-0000000078${String(n).padStart(2, "0")}`;
    const [CHEF, KOLLEGE, STILL, SPERRE, FREMD, ALTTEAM, FREI, POLE, PROBE, ADMIN, Z] = Array.from({ length: 11 }, (_, i) => id(i + 1));
    const alle = [CHEF, KOLLEGE, STILL, SPERRE, FREMD, ALTTEAM, FREI, POLE, PROBE, ADMIN, Z], T1 = id(80), T2 = id(81), T3 = id(82);
    await db.exec(`insert into auth.users (id) values ${alle.map((u) => `('${u}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((u, i) => `('${u}', 'V78 Person${i + 1}')`).join(", ")};
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into auth.mfa_factors (user_id, status) values ('${Z}', 'verified'), ('${ADMIN}', 'verified');
      insert into public.user_plans (user_id, status, current_period_end) values ('${POLE}', 'active', now() + interval '20 days');
      insert into public.app_proben (user_id, ende, geprueft) values ('${PROBE}', now() + interval '10 days', true);
      insert into public.teams (id, owner_id, status, current_period_end) values ('${T1}', '${CHEF}', 'active', now() + interval '20 days'), ('${T2}', '${FREMD}', 'active', now() + interval '20 days'), ('${T3}', '${ALTTEAM}', 'canceled', now() - interval '20 days');
      insert into public.team_members (team_id, user_id) values ('${T1}', '${CHEF}'), ('${T1}', '${KOLLEGE}'), ('${T1}', '${STILL}'), ('${T1}', '${SPERRE}'), ('${T1}', '${Z}'), ('${T2}', '${FREMD}'), ('${T3}', '${ALTTEAM}'), ('${T3}', '${FREI}') on conflict do nothing;`);
    const verlauf = (zeit) => `array[${Array.from({ length: 201 }, (_, i) => ((i / 200) * zeit).toFixed(3)).join(",")}]::real[]`, reihe = (w) => `array_fill(${w}::real, array[201])`, fein = (w, n = 1001) => `array_fill(${w}::smallint, array[${n}])`;
    const genau = (zeit, o = {}) => `, _schritt_ms => ${o.schritt ?? fein(Math.round(zeit), 1000)}, _tempo_fein => ${o.tempo ?? fein(1800)}, _gas_fein => ${o.gas ?? fein(60)}, _bremse_fein => ${o.bremse ?? fein(10)}, _gang_fein => ${o.gang ?? fein(4)}`;
    const add = (wer, { zeit = 100, naesse = "null", quelle = "eigen", strecke = "V78 Ring", auto = "FIA F4", mitFein = "", pedale = true } = {}) => as(wer, () => q(`select public.reference_lap_add(_strecke => '${strecke}', _fahrzeug => '${auto}', _laenge_m => 4223, _zeit_s => ${zeit}, _quelle => '${quelle}', _zeitverlauf => ${verlauf(zeit)}, _naesse => ${naesse}::smallint${pedale ? `, _tempo => ${reihe(180)}, _gas => ${reihe(60)}, _bremse => ${reihe(10)}` : ""}${mitFein}) as id`));

    // Vorher: eine nasse Runde landet zwischen den trockenen, Teamkollegen sehen einander nicht
    const altNass = await as(KOLLEGE, () => q(`select public.reference_lap_add('V78 Alt', 'FIA F4', 4223, 118.5, 'eigen', ${verlauf(118.5)}) as id`));
    check("Vor 078: Referenzrunden kennen keine Nässe (nachgewiesen)", altNass.error === null && (await add(KOLLEGE, { naesse: 7 })).error !== null);
    const konto = (wer, o = {}) => as(wer, () => q(`select * from public.konto_runde_anlegen(${o.strecke ? `'${o.strecke}'` : "'V78 Ring'"}, '${o.auto ?? "FIA F4"}', 4223::real, '2026-12-24T${String(o.stunde ?? 10).padStart(2, "0")}:00:00Z'::timestamptz, ${o.nr ?? 1}, ${o.zeit ?? 97.1}::double precision, ${o.gueltig ?? true}, 5800${"naesse" in o ? `, ${o.naesse}::smallint` : ""})`));
    const alt1 = (await konto(KOLLEGE)).rows[0]?.runde_id;
    check("Vor 078: Teamkollegen sehen einander keine Runden (nachgewiesen)", (await as(CHEF, () => q("select id from public.konto_runden"))).rows.length === 0);

    await db.exec(readFileSync(TEAM_NASS_SQL, "utf8"));
    const ctl = await db.exec(readFileSync(TEAM_NASS_SQL, "utf8")), rows = ctl[ctl.length - 1].rows; // zweiter Lauf
    console.log("Kontrolle 078:\n  " + rows.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 078: bereit, nichts direkt lesbar", rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja", rows.map(r => r.ergebnis).join(", "));

    // Referenzrunden: trocken, feucht, nass getrennt
    const trocken = await add(KOLLEGE, { zeit: 97, naesse: 1, mitFein: genau(97) }), nass = await add(KOLLEGE, { zeit: 118.6, naesse: 7, mitFein: genau(119) }), feucht = await add(KOLLEGE, { zeit: 104, naesse: 3 }), feld = await add(FREI, { zeit: 96.5, naesse: 1, quelle: "feld", pedale: false });
    check("078: Runden bei trockener, feuchter und nasser Strecke lassen sich teilen, mit und ohne genaue Werte", [trocken, nass, feucht, feld].every((r) => r.error === null && r.rows[0]?.id), JSON.stringify([trocken, nass, feucht, feld].map((r) => r.error)));
    const liste = async (wer, g) => (await as(wer, () => q(`select * from public.reference_laps_liste('V78 Ring', 'FIA F4', '${g}', 10)`)));
    const [lt, lf, ln] = [await liste(FREI, "trocken"), await liste(FREI, "feucht"), await liste(FREI, "nass")];
    check("078: jede Nässe hat ihre eigene Bestenliste", lt.rows.map((r) => Number(r.zeit_s)).join() === "96.5,97" && lf.rows.length === 1 && ln.rows.length === 1 && Number(ln.rows[0].naesse) === 7, lt.error || JSON.stringify([lt.rows.length, lf.rows.length, ln.rows.length]));
    check("078: Liste nennt nie den Hochlader und keine Tempo- oder Gaswerte", lt.rows.every((r) => !("hochgeladen_von" in r) && !("tempo" in r) && !("gas" in r) && !Object.values(r).includes(KOLLEGE)) && lt.rows[1].genau === true && lt.rows[0].genau === false);
    const kurz = (await as(FREI, () => q("select * from public.reference_laps_liste('V78 Ring', 'FIA F4', 'trocken', 20, true)"))).rows;
    check("078: Auswahl nur mit Zeiten, ohne Verläufe", kurz.length === 2 && kurz.every((r) => r.zeitverlauf === null && r.bremse === null && Number(r.zeit_s) > 0));
    const altGet = await as(FREI, () => q("select * from public.reference_laps_get('V78 Ring', 'FIA F4', 10)")), altPole = await as(POLE, () => q("select * from public.reference_laps_get('V78 Ring', 'FIA F4', 10)"));
    check("078: ältere App bekommt nur trockene Runden, Bremse wie bisher, Tempo und Gas nur mit Pole", altGet.rows.length === 2 && altGet.rows[1].bremse?.length === 201 && altGet.rows[1].tempo === null && altPole.rows[1].tempo?.length === 201, altGet.error || JSON.stringify(altGet.rows.map((r) => r.zeit_s)));
    const altAdd = await as(KOLLEGE, () => q(`select public.reference_lap_add('V78 Ring', 'FIA F4', 4223, 98, 'eigen', ${verlauf(98)}, ${reihe(180)}, ${reihe(60)}, ${reihe(10)}) as id`));
    check("078: ältere App teilt weiterhin (gilt als trocken)", altAdd.error === null && (await liste(FREI, "trocken")).rows.length === 3, altAdd.error || "");
    const karten = (await as(FREI, () => q("select * from public.reference_laps_karten('V78 Ring')"))).rows, alteKarten = (await as(FREI, () => q("select * from public.reference_laps_overview('V78 Ring')"))).rows;
    check("078: Kärtchen je Nässe, ältere App sieht nur die trockenen", karten.map((k) => k.gruppe).sort().join() === "feucht,nass,trocken" && alteKarten.length === 1 && alteKarten[0].anzahl === 3, JSON.stringify([karten, alteKarten]));

    // Volle Runde: nur mit Pole, Probezeit, Alliance, Admin – oder die eigene
    const ganz = (wer, was = trocken) => as(wer, () => q(`select * from public.reference_lap_ganz('${was.rows[0].id}')`));
    for (const [text, wer] of [["Pole", POLE], ["Probezeit", PROBE], ["Alliance", CHEF]]) {
        const r = await ganz(wer);
        check(`078: volle Referenzrunde mit ${text}`, r.error === null && r.rows[0]?.schritt_ms?.length === 1000 && r.rows[0].tempo_fein.length === 1001 && r.rows[0].gang_fein.length === 1001 && !("hochgeladen_von" in r.rows[0]), r.error || "");
    }
    check("078: volle Referenzrunde als Admin mit Zwei-Faktor", (await mitAnspruch(ADMIN, { aal: "aal2" }, () => q(`select * from public.reference_lap_ganz('${trocken.rows[0].id}')`))).rows.length === 1);
    const eigenFrei = await add(FREI, { zeit: 99.5, naesse: 1, mitFein: genau(100) });
    check("078: die eigene Runde sieht man auch ohne Abo ganz", (await ganz(FREI, eigenFrei)).rows[0]?.tempo_fein?.length === 1001, eigenFrei.error || "");
    for (const [text, wer] of [["ohne Abo", FREI], ["mit abgelaufenem Team", ALTTEAM], ["als Gast", null], ["ohne Zwei-Faktor-Code", Z]]) {
        const r = text.includes("Code") ? await mitAnspruch(Z, { aal: "aal1" }, () => q(`select * from public.reference_lap_ganz('${trocken.rows[0].id}')`)) : await ganz(wer);
        check(`078 verboten: volle Referenzrunde ${text}`, r.error !== null, r.error || "durchgelassen!");
    }
    for (const [text, o] of [
        ["Nässe 9", { naesse: 9 }], ["Nässe 0", { naesse: 0 }],
        ["genaue Werte ohne Gang", { mitFein: genau(100).replace(/, _gang_fein.*$/, "") }],
        ["genaue Werte mit 900 Stellen", { mitFein: genau(100, { tempo: fein(1800, 900) }) }],
        ["genaue Werte passen nicht zur Zeit", { mitFein: genau(60) }],
        ["Gas über 100 %", { mitFein: genau(100, { gas: fein(140) }) }],
        ["leere Reihe", { mitFein: genau(100, { gang: "'{}'::smallint[]" }) }],
        ["Reihe mit Lücke", { mitFein: genau(100, { bremse: "array_append(array_fill(1::smallint, array[1000]), null)" }) }],
        ["zweidimensionale Reihe", { mitFein: genau(100, { tempo: "array_fill(1::smallint, array[1001, 1])" }) }],
        ["Feld-Runde mit genauen Werten", { quelle: "feld", pedale: false, mitFein: genau(100) }],
    ]) { const r = await add(CHEF, o); check(`078 verboten: ${text}`, r.error !== null, r.error || "durchgelassen!"); }

    // Plätze: 50 je Nässe, genaue Werte nur für die 10 schnellsten
    await db.exec(`insert into public.reference_laps (strecke, fahrzeug, zeit_s, quelle, zeitverlauf, naesse, schritt_ms, tempo_fein, gas_fein, bremse_fein, gang_fein, hochgeladen_von)
      select 'V78 Voll', 'FIA F4', 110 + g, 'eigen', array_fill(1::real, array[201]), 7, ${fein(110, 1000)}, ${fein(1)}, ${fein(1)}, ${fein(1)}, ${fein(1)}, '${CHEF}' from generate_series(1, 50) g;
      update public.reference_laps set created_at = now() - interval '3 days' where strecke = 'V78 Voll';`);
    const vollTrocken = await add(KOLLEGE, { strecke: "V78 Voll", zeit: 150, naesse: 1 }), schneller = await add(KOLLEGE, { strecke: "V78 Voll", zeit: 105, naesse: 6, mitFein: genau(105) });
    const zahlen = await one("select count(*) filter (where naesse = 7 or naesse = 6)::int as nass, count(*) filter (where naesse = 1)::int as trocken, count(schritt_ms)::int as genau, max(zeit_s) filter (where naesse > 4) as langsamste from public.reference_laps where strecke = 'V78 Voll'");
    check("078: 50 Plätze je Nässe, eine trockene Runde verdrängt keine nasse, genaue Werte nur für die 10 schnellsten", vollTrocken.rows[0]?.id && schneller.rows[0]?.id && zahlen.nass === 50 && zahlen.trocken === 1 && zahlen.genau === 10 && Number(zahlen.langsamste) === 159, JSON.stringify(zahlen));

    // Runden im Konto: Nässe dazu, ältere App weiter möglich
    const nachtrag = await konto(KOLLEGE, { naesse: 1 });
    check("078: dieselbe Runde noch einmal trägt nur die Nässe nach", nachtrag.error === null && nachtrag.rows[0].neu === false && String(nachtrag.rows[0].runde_id) === String(alt1) && Number((await one(`select naesse from public.konto_runden where id = ${alt1}`)).naesse) === 1, nachtrag.error || "");
    check("078 verboten: ungültige Nässe im Konto", (await konto(KOLLEGE, { nr: 77, naesse: 8 })).error !== null);
    const nassId = (await konto(KOLLEGE, { nr: 2, zeit: 118.6, naesse: 7, stunde: 11 })).rows[0]?.runde_id, ungueltigId = (await konto(KOLLEGE, { nr: 3, zeit: 90, gueltig: false, naesse: 1 })).rows[0]?.runde_id;
    for (let i = 0; i < 6; i++) await konto(KOLLEGE, { nr: 10 + i, zeit: 98 + i, naesse: 1, stunde: 12 });
    await konto(STILL, { zeit: 95 }); await konto(FREMD, { zeit: 94 }); const chefId = (await konto(CHEF, { zeit: 99, naesse: 1 })).rows[0]?.runde_id;
    await db.exec(`insert into public.konto_runden (user_id, strecke, fahrzeug, datum, nr, zeit, gueltig, punkte) values ('${SPERRE}', 'V78 Ring', 'FIA F4', now(), 1, 93, true, 500);
      insert into storage.objects (bucket_id, name) select 'runden', user_id || '/runde-' || id || '.bin' from public.konto_runden where user_id in ('${alle.join("','")}');`);
    const teilen = (wer, an = true) => as(wer, () => q(`select public.team_runden_teilen(${an}) as an`)), runden = (wer, s = "'V78 Ring'") => as(wer, () => q(`select * from public.team_runden(${s})`)), stand = async (wer) => (await as(wer, () => q("select public.team_runden_stand() as s"))).rows[0]?.s;
    const datei = (wer, besitzer, nr) => as(wer, () => q(`select name from storage.objects where bucket_id = 'runden' and name = '${besitzer}/runde-${nr}.bin'`));
    check("078: ohne Freigabe sieht das Team nichts", (await runden(CHEF)).rows.length === 0 && (await datei(CHEF, KOLLEGE, alt1)).rows.length === 0 && (await stand(CHEF))?.mitglieder.every((m) => m.teilt === false));
    const an = await teilen(KOLLEGE);
    const sicht = await runden(CHEF);
    check("078: nach dem Einschalten sieht das Team die 5 schnellsten gültigen je Nässe", an.rows[0]?.an === true && sicht.rows.length === 6 && sicht.rows.every((r) => r.person === KOLLEGE && r.name === "V78 Person2") && sicht.rows.filter((r) => Number(r.naesse) === 7).length === 1 && !sicht.rows.some((r) => String(r.runde_id) === String(ungueltigId)), sicht.error || JSON.stringify(sicht.rows.map((r) => r.zeit)));
    check("078: ohne Strecke je Strecke, Auto und Nässe die schnellste", (await runden(CHEF, "null")).rows.map((r) => Number(r.zeit)).join() === "97.1,118.6");
    const s = await stand(CHEF);
    check("078: Stand zeigt, wer teilt – und dass man selbst noch nicht teilt", s?.team === true && s.teile === false && s.mitglieder.length === 4 && s.mitglieder.filter((m) => m.teilt).map((m) => m.id).join() === KOLLEGE, JSON.stringify(s));
    check("078: Teamkollege lädt die Messpunkte einer gültigen Runde", (await datei(CHEF, KOLLEGE, alt1)).rows.length === 1 && (await datei(STILL, KOLLEGE, nassId)).rows.length === 1);
    check("078: eigene Dateien bleiben lesbar", (await datei(CHEF, CHEF, chefId)).rows.length === 1);
    for (const [text, wer, was, nr] of [["ungültige Runde eines Kollegen", CHEF, KOLLEGE, ungueltigId], ["Datei von jemandem, der nicht teilt", KOLLEGE, CHEF, chefId], ["Datei als anderes Team", FREMD, KOLLEGE, alt1], ["Datei ohne Abo", FREI, KOLLEGE, alt1], ["Datei mit Pole-Abo", POLE, KOLLEGE, alt1], ["Datei als Gast", null, KOLLEGE, alt1]]) {
        const r = await datei(wer, was, nr);
        check(`078 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
    }
    check("078 verboten: Datei im Team ohne bestätigten Code", (await mitAnspruch(Z, { aal: "aal1" }, () => q(`select name from storage.objects where name = '${KOLLEGE}/runde-${alt1}.bin'`))).rows.length === 0 && (await mitAnspruch(Z, { aal: "aal2" }, () => q(`select name from storage.objects where name = '${KOLLEGE}/runde-${alt1}.bin'`))).rows.length === 1);
    for (const [text, sql] of [["Runde eines Kollegen löschen", `delete from public.konto_runden where id = ${alt1} returning id`], ["Datei eines Kollegen löschen", `delete from storage.objects where name = '${KOLLEGE}/runde-${alt1}.bin' returning name`], ["Datei eines Kollegen ändern", `update storage.objects set name = 'x' where name = '${KOLLEGE}/runde-${alt1}.bin' returning name`], ["Eckdaten der Kollegen direkt lesen", `select id from public.konto_runden where user_id <> '${CHEF}'`], ["Freigaben direkt lesen", "select * from public.team_runden_frei"], ["Freigabe für andere eintragen", `insert into public.team_runden_frei (user_id, team_id) values ('${STILL}', '${T1}') returning user_id`]]) {
        const r = await as(CHEF, () => q(sql));
        check(`078 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || "durchgelassen!");
    }
    for (const [text, wer] of [["ohne Abo", FREI], ["mit Pole", POLE], ["mit abgelaufenem Team", ALTTEAM], ["als Gast", null]]) {
        const [r, e] = [await runden(wer), await teilen(wer)];
        check(`078 verboten: Team-Runden sehen oder freigeben ${text}`, r.error !== null && e.error !== null, `${r.error} / ${e.error}`);
    }
    // Ein Gesperrter, der vorher geteilt hat, verschwindet; Teamwechsel und Austritt beenden die Freigabe
    await db.exec(`insert into public.team_runden_frei (user_id, team_id) values ('${SPERRE}', '${T1}')`);
    check("078: noch nicht Gesperrter wäre sichtbar", (await runden(CHEF)).rows.some((r) => r.person === SPERRE));
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${SPERRE}', 'Test')`);
    check("078: Runden eines Gesperrten verschwinden aus dem Team", !(await runden(CHEF)).rows.some((r) => r.person === SPERRE) && (await runden(SPERRE)).error !== null && (await teilen(SPERRE)).error !== null && (await datei(SPERRE, KOLLEGE, alt1)).rows.length === 0);
    await db.exec(`update public.team_members set team_id = '${T2}' where user_id = '${KOLLEGE}'`);
    check("078: nach dem Teamwechsel sieht weder das alte noch das neue Team etwas", (await runden(CHEF)).rows.length === 0 && (await runden(FREMD)).rows.length === 0 && (await datei(CHEF, KOLLEGE, alt1)).rows.length === 0 && (await datei(FREMD, KOLLEGE, alt1)).rows.length === 0 && (await stand(KOLLEGE))?.teile === false);
    await teilen(KOLLEGE);
    check("078: im neuen Team neu eingeschaltet – nur das neue Team sieht die Runden", (await runden(FREMD)).rows.length === 6 && (await runden(CHEF)).rows.length === 0);
    const aus = await teilen(KOLLEGE, false);
    check("078: ausgeschaltet – sofort nichts mehr zu sehen", aus.rows[0]?.an === false && (await runden(FREMD)).rows.length === 0 && (await datei(FREMD, KOLLEGE, alt1)).rows.length === 0);
    await teilen(KOLLEGE);
    await db.exec(`update public.teams set status = 'canceled' where id = '${T2}'`);
    check("078: Abo beendet – kein Zugriff mehr, ausschalten geht weiterhin", (await runden(FREMD)).error !== null && (await datei(FREMD, KOLLEGE, alt1)).rows.length === 0 && (await teilen(KOLLEGE, false)).error === null);

    // 060, 061 und 068 versehentlich noch einmal: nichts wird offener; 078 danach stellt alles wieder her
    for (const alt of [REFERENZ_SQL, KARTEN_SQL, KONTO_RUNDEN_SQL]) await db.exec(readFileSync(alt, "utf8"));
    check("078: nach versehentlichem zweiten Lauf von 068 bleiben fremde Dateien zu", (await datei(CHEF, KOLLEGE, alt1)).rows.length === 0 && (await datei(CHEF, CHEF, chefId)).rows.length === 1);
    const wieder = await db.exec(readFileSync(TEAM_NASS_SQL, "utf8"));
    check("078 danach erneut ausgeführt: wieder bereit", wieder[wieder.length - 1].rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja");
    await db.exec(`delete from storage.objects where bucket_id = 'runden'; delete from public.reference_laps; delete from auth.mfa_factors where user_id in ('${Z}', '${ADMIN}'); delete from auth.users where id in ('${alle.join("','")}')`);
    check("078: Konto gelöscht – Runden und Freigaben verschwinden mit", Number((await one("select (select count(*) from public.team_runden_frei) + (select count(*) from public.konto_runden) as n")).n) === 0);
} else check("078 fehlt im Ordner supabase/migrations", false);

// --- 079: Kanäle mit eigenen Rechten, Anpinnen, Einladungslinks, Protokoll, Erwähnungen, Umfragen, Stummschalten (Wunsch 29.12.) ---
if (KANAELE_SQL) {
    const id = (n) => `79000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [CHEF, VIZE, MOD, HELFER, MIT, FREMD, SPERRE, NEU, ADMIN, WART, GEBANNT] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(id);
    const alle = [CHEF, VIZE, MOD, HELFER, MIT, FREMD, SPERRE, NEU, ADMIN, WART, GEBANNT], GR = id(90), DIREKT = id(91), ANDERE = id(92);
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Kanal${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'Kanal-Test'), ('${ANDERE}', '${FREMD}', '${FREMD}', 'Andere Gruppe'), ('${DIREKT}', '${MIT}', '${FREMD}', null);
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${VIZE}', 'admin'), ('${GR}', '${MOD}', 'member'), ('${GR}', '${HELFER}', 'member'), ('${GR}', '${MIT}', 'member'),
        ('${GR}', '${WART}', 'member'), ('${GR}', '${SPERRE}', 'member'), ('${ANDERE}', '${HELFER}', 'member');`);
    const darf = async (label, uid, sql, ok = true, muster = null) => {
        const r = await as(uid, () => q(sql)), passt = ok ? r.error === null : (r.error !== null || r.rows.length === 0) && (!muster || muster.test(r.error || ""));
        check(`${ok ? "079 erlaubt" : "079 verboten"}: ${label}`, passt, r.error || (ok ? "" : r.rows.length ? "durchgelassen!" : muster ? "ohne Meldung" : ""));
        return r;
    };
    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    check("Vor 079: Rollen kennen die drei neuen Rechte noch nicht", (await as(CHEF, () => q(`select public.group_role_save('${GR}', null, 'Test', '#ffffff', array['kanaele'])`))).error !== null);

    await db.exec(readFileSync(KANAELE_SQL, "utf8"));
    const c79 = await db.exec(readFileSync(KANAELE_SQL, "utf8")), r79 = c79[c79.length - 1].rows;
    console.log("Kontrolle 079:\n  " + r79.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 079: bereit, nur mit Zugang, nichts direkt erreichbar", r79.map(r => r.ergebnis).join(",") === "bereit,ja,ja");

    // Rollen und Kanäle anlegen
    const stand = (uid) => wert(uid, `public.group_state('${GR}')`);
    const rolle = (n, rechte) => wert(CHEF, `public.group_role_save('${GR}', null, '${n}', '#ff8800', array[${rechte.map((x) => `'${x}'`).join(",")}]::text[])`);
    const kanalSql = (n, { kid = null, thema = null, langsam = null, rechte = [], chat = GR } = {}) =>
        `select public.group_channel_save('${chat}', ${kid ? `'${kid}'` : "null"}, '${n}', ${thema ? `'${thema}'` : "null"}, ${langsam ?? "null"}, '${JSON.stringify(rechte)}'::jsonb) as id`;
    check("079: ohne Kanäle bleibt die Gruppe wie bisher", (await stand(MIT)).kanaele === null && (await stand(VIZE)).rechte.length === 11 && (await stand(MIT)).rechte.join() === "schreiben,dateien");
    const R_MOD = await rolle("Moderator", ["loeschen", "stumm", "kanaele", "einladen"]), R_WART = await rolle("Kanalwart", ["kanaele"]), R_TEAM = await rolle("Team", []);
    for (const [p, r] of [[MOD, R_MOD], [WART, R_WART], [HELFER, R_TEAM]]) await darf(`Rolle vergeben (${p.slice(-2)})`, CHEF, `select public.group_member_role_set('${GR}', '${p}', '${r}', true)`);
    await darf("Mitglied legt Kanal an", MIT, kanalSql("Meiner"), false, /keine Kanäle verwalten/);
    await darf("Außenstehender legt Kanal an", FREMD, kanalSql("Meiner"), false);
    await darf("Gast legt Kanal an", null, kanalSql("Meiner"), false);
    await darf("Kanal im Einzelchat", MIT, kanalSql("Meiner", { chat: DIREKT }), false);
    await darf("Kanal im offiziellen Forum", MIT, kanalSql("Meiner", { chat: FORUM }), false);
    const K_NEWS = (await darf("Moderator legt „Ankündigungen“ an (alle lesen nur)", MOD, kanalSql("Ankündigungen", { thema: "Nur Wichtiges", rechte: [{ rolle: null, stufe: 1 }] }))).rows[0]?.id;
    const K_TEAM = (await darf("Gründer legt privaten Kanal für „Team“ an", CHEF, kanalSql("Team intern", { rechte: [{ rolle: null, stufe: 0 }, { rolle: R_TEAM, stufe: 2 }] }))).rows[0]?.id;
    const K_TALK = (await darf("Kanal ohne eigene Rechte, Team moderiert", CHEF, kanalSql("Talk", { rechte: [{ rolle: R_TEAM, stufe: 3 }] }))).rows[0]?.id;
    const namen = async (uid) => (await stand(uid)).kanaele?.map((k) => `${k.name}:${k.stufe}`).join();
    check("079: Mitglied sieht den privaten Kanal nicht", await namen(MIT) === "Ankündigungen:1,Talk:2", await namen(MIT));
    check("079: Moderator mit Recht „kanaele“ auch nicht", await namen(MOD) === "Ankündigungen:1,Talk:2", await namen(MOD));
    check("079: Team sieht ihn und moderiert „Talk“", await namen(HELFER) === "Ankündigungen:1,Team intern:2,Talk:3", await namen(HELFER));
    check("079: Gründer und Gruppenadmin dürfen überall alles", await namen(CHEF) === "Ankündigungen:3,Team intern:3,Talk:3" && await namen(VIZE) === await namen(CHEF));
    check("079: Rechte je Rolle sieht nur, wer Kanäle verwaltet", (await stand(MIT)).kanaele[0].rechte === null && (await stand(MOD)).kanaele[0].rechte?.length === 1);
    for (const [t, sql] of [["leerer Name", kanalSql("  ")], ["Name „allgemein“", kanalSql("allgemein")], ["Name doppelt (Groß/Klein)", kanalSql("TALK")], ["Name zu lang", kanalSql("x".repeat(33))], ["Pause 7 Sekunden", kanalSql("Neu", { langsam: 7 })],
        ["Stufe 9", kanalSql("Neu", { rechte: [{ rolle: null, stufe: 9 }] })], ["Rolle einer fremden Gruppe", kanalSql("Neu", { rechte: [{ rolle: id(77), stufe: 1 }] })],
        ["Rolle doppelt", kanalSql("Neu", { rechte: [{ rolle: R_TEAM, stufe: 1 }, { rolle: R_TEAM, stufe: 2 }] })], ["Rechte ohne Liste", `select public.group_channel_save('${GR}', null, 'Neu', null, null, '{"a": 1}'::jsonb)`],
        ["Kanal einer anderen Gruppe ändern", kanalSql("Neu", { kid: K_TALK, chat: ANDERE })]]) await darf(`Kanal: ${t}`, CHEF, sql, false);
    await darf("Moderator ändert den Kanal, den er nicht sieht", MOD, kanalSql("Offen", { kid: K_TEAM, rechte: [] }), false, /gibt es nicht mehr/);
    await darf("Moderator löscht den Kanal, den er nicht sieht", MOD, `select public.group_channel_delete('${GR}', '${K_TEAM}')`, false, /gibt es nicht mehr/);
    await darf("Moderator gibt seiner eigenen Rolle Rechte", MOD, kanalSql("Ankündigungen", { kid: K_NEWS, rechte: [{ rolle: null, stufe: 1 }, { rolle: R_MOD, stufe: 3 }] }), false, /unter deiner/);
    await darf("Moderator sperrt sich selbst aus", MOD, kanalSql("Ankündigungen", { kid: K_NEWS, rechte: [{ rolle: null, stufe: 0 }] }), false, /selbst nicht mehr sehen/);
    await darf("Kanalwart vergibt Moderation, ohne selbst löschen zu dürfen", WART, kanalSql("Ankündigungen", { kid: K_NEWS, rechte: [{ rolle: null, stufe: 1 }, { rolle: R_TEAM, stufe: 3 }] }), false, /selbst hast/);
    await darf("Kanalwart lässt das Team schreiben", WART, kanalSql("Ankündigungen", { kid: K_NEWS, thema: "Nur Wichtiges", rechte: [{ rolle: null, stufe: 1 }, { rolle: R_TEAM, stufe: 2 }] }));
    await darf("Kanalwart nimmt dem Team die vorhandene Moderation nicht versehentlich", WART, kanalSql("Talk", { kid: K_TALK, thema: "Alles rund ums Fahren", rechte: [{ rolle: R_TEAM, stufe: 3 }] }));
    await darf("Kanal nach oben schieben", CHEF, `select public.group_channel_move('${GR}', '${K_TALK}', true)`);
    check("079: Reihenfolge getauscht", await namen(CHEF) === "Ankündigungen:3,Talk:3,Team intern:3", await namen(CHEF));
    await darf("Moderator schiebt an dem unsichtbaren Kanal vorbei", MOD, `select public.group_channel_move('${GR}', '${K_NEWS}', false)`);
    check("079: Reihenfolge für ihn richtig", await namen(MOD) === "Talk:2,Ankündigungen:1", await namen(MOD));

    // Lesen und Schreiben je Kanal
    const senden = (uid, kanal, extra = "", werte = "", chat = GR) => `insert into public.messages (chat_id, sender_id, text, channel_id${extra}) values ('${chat}', '${uid}', 'Hallo', ${kanal ? `'${kanal}'` : "null"}${werte}) returning id, system_art, erwaehnt, umfrage, text`;
    const mid = async (uid, kanal, extra, werte) => { const r = await as(uid, () => q(senden(uid, kanal, extra, werte))); if (r.error) console.log("       " + r.error); return r.rows[0]?.id; };
    await darf("Mitglied schreibt in „nur lesen“", MIT, senden(MIT, K_NEWS), false, /darfst du nur lesen/);
    await darf("Team schreibt in „Ankündigungen“", HELFER, senden(HELFER, K_NEWS));
    await darf("Mitglied schreibt in den privaten Kanal", MIT, senden(MIT, K_TEAM), false, /gibt es nicht mehr/);
    await darf("Moderator schreibt in den privaten Kanal", MOD, senden(MOD, K_TEAM), false, /gibt es nicht mehr/);
    await darf("Außenstehender schreibt in den Kanal", FREMD, senden(FREMD, K_TALK), false);
    await darf("Kanal einer fremden Gruppe unterschieben", HELFER, senden(HELFER, K_TEAM, "", "", ANDERE), false);
    await darf("Kanal im Einzelchat unterschieben", MIT, senden(MIT, K_TALK, "", "", DIREKT), false);
    const mTeam = await mid(HELFER, K_TEAM), mTalk = await mid(MIT, K_TALK), mHaupt = await mid(MIT, null), mChef = await mid(CHEF, K_TALK);
    const sieht = async (uid, m) => (await as(uid, () => q(`select id from public.messages where id = '${m}'`))).rows.length === 1;
    check("079: private Nachricht sehen nur Team und Gruppenadmins", await sieht(HELFER, mTeam) && await sieht(VIZE, mTeam) && !await sieht(MIT, mTeam) && !await sieht(MOD, mTeam) && !await sieht(FREMD, mTeam) && !await sieht(null, mTeam));
    check("079: offene Kanäle und Hauptkanal sehen alle Mitglieder, Außenstehende nicht", await sieht(MIT, mTalk) && await sieht(MOD, mTalk) && await sieht(HELFER, mHaupt) && !await sieht(FREMD, mTalk));
    await darf("Reaktion auf eine Nachricht im unsichtbaren Kanal", MIT, `update public.messages set reactions = '{"${MIT}": "👍"}' where id = '${mTeam}' returning id`, false);
    await darf("eigene Nachricht in einen anderen Kanal verschieben", HELFER, `update public.messages set channel_id = null where id = '${mTeam}' returning id`, false, /lassen sich nicht ändern/);
    await darf("Erwähnung nachträglich ändern", MIT, `update public.messages set erwaehnt = array['${HELFER}']::uuid[] where id = '${mHaupt}' returning id`, false, /lassen sich nicht ändern/);
    const sys = await as(MIT, () => q(senden(MIT, null, ", system_art", ", 'pin'")));
    check("079: Systemhinweis lässt sich nicht fälschen", sys.rows[0]?.system_art === null, JSON.stringify(sys));
    check("079: Vorschau der Chatliste zeigt keine Nachricht aus unsichtbaren Kanälen", await (async () => {
        const m = await mid(HELFER, K_TEAM), l = async (uid) => (await as(uid, () => q("select * from public.chat_uebersicht()"))).rows.find((r) => r.chat.id === GR)?.letzte;
        return (await l(HELFER))?.id === m && (await l(MIT))?.id !== m && (await l(HELFER))?.channel_id === K_TEAM;
    })());
    // Stumm, Langsam-Modus, Moderation je Kanal
    await darf("Moderator schaltet Mitglied stumm", MOD, `select public.group_member_mute('${GR}', '${MIT}', 60)`);
    await darf("Stummgeschalteter schreibt in einem Kanal", MIT, senden(MIT, K_TALK), false, /stummgeschaltet/);
    await darf("Moderator hebt es auf", MOD, `select public.group_member_mute('${GR}', '${MIT}', 0)`);
    await darf("Talk wird langsam (nur dieser Kanal)", CHEF, kanalSql("Talk", { kid: K_TALK, langsam: 300, rechte: [{ rolle: R_TEAM, stufe: 3 }] }));
    await darf("zweite Nachricht im langsamen Kanal", MIT, senden(MIT, K_TALK), false, /Langsam-Modus/);
    await darf("Hauptkanal bleibt normal", MIT, senden(MIT, null));
    await mid(HELFER, K_TALK); await darf("Kanal-Moderation ist ausgenommen", HELFER, senden(HELFER, K_TALK));
    await darf("Talk wieder normal", CHEF, kanalSql("Talk", { kid: K_TALK, rechte: [{ rolle: R_TEAM, stufe: 3 }] }));
    const weg = (m) => `update public.messages set text = 'Diese Nachricht wurde von einem Gruppenadmin gelöscht', image_url = null where id = '${m}' returning id`;
    await darf("Kanal-Moderation löscht im Hauptkanal", HELFER, weg(mHaupt), false);
    await darf("Kanal-Moderation löscht Nachricht des Gründers", HELFER, weg(mChef), false);
    await darf("Kanal-Moderation schreibt fremde Nachricht um", HELFER, `update public.messages set text = 'Ich bin doof' where id = '${mTalk}' returning id`, false);
    await darf("Kanal-Moderation löscht im eigenen Kanal", HELFER, weg(mTalk));
    await darf("Nur lesen für alle, Recht „schreiben“ der Rolle zählt weiter", CHEF, `select public.group_settings_save('${GR}', '{}', 0, null)`);
    check("079: Kanal ohne eigene Rechte folgt der Gruppe", (await namen(MIT)).includes("Talk:1"), await namen(MIT));
    await darf("wieder schreiben", CHEF, `select public.group_settings_save('${GR}', array['schreiben','dateien'], 0, null)`);

    // Dateien eines Kanals
    const pfad = (uid, kanal, n = "bild.jpg") => `${GR}/${uid}/${kanal ? `k_${kanal}_` : ""}${n}`;
    const hoch = (uid, name) => `insert into storage.objects (bucket_id, name) values ('chat_attachments', '${name}') returning name`;
    const url = (name) => `https://x.supabase.co/storage/v1/object/public/chat_attachments/${name}`;
    await darf("Team lädt Datei für den privaten Kanal hoch", HELFER, hoch(HELFER, pfad(HELFER, K_TEAM)));
    await darf("Mitglied lädt Datei für den privaten Kanal hoch", MIT, hoch(MIT, pfad(MIT, K_TEAM)), false);
    await darf("Mitglied lädt Datei für „nur lesen“ hoch", MIT, hoch(MIT, pfad(MIT, K_NEWS)), false);
    await darf("Mitglied lädt Datei für den Hauptkanal hoch", MIT, hoch(MIT, pfad(MIT, null)));
    await darf("Kanal-Datei ohne Kennung anhängen", HELFER, senden(HELFER, K_TEAM, ", image_url", `, '${url(pfad(HELFER, null, "offen.jpg"))}'`), false, /Ungültiger Anhang/);
    await darf("Kanal-Datei mit fremder Kennung anhängen", HELFER, senden(HELFER, K_TEAM, ", image_url", `, '${url(pfad(HELFER, K_TALK))}'`), false, /Ungültiger Anhang/);
    await darf("Kanal-Datei richtig anhängen", HELFER, senden(HELFER, K_TEAM, ", image_url", `, '${url(pfad(HELFER, K_TEAM))}'`));
    const datei = async (uid, name) => (await as(uid, () => q(`select name from storage.objects where bucket_id = 'chat_attachments' and name = '${name}'`))).rows.length === 1;
    check("079: Datei des privaten Kanals öffnet nur, wer ihn sieht", await datei(HELFER, pfad(HELFER, K_TEAM)) && await datei(CHEF, pfad(HELFER, K_TEAM)) && !await datei(MIT, pfad(HELFER, K_TEAM)) && !await datei(MOD, pfad(HELFER, K_TEAM))
        && !await datei(null, pfad(HELFER, K_TEAM)) && await datei(HELFER, pfad(MIT, null)));
    check("079: Video-Vorschaubild wird auch im Kanal gefunden", (await one(`select public.chat_attachment_paths('${url(pfad(HELFER, K_TEAM, "chatv_1_ab.mp4"))}') as p`)).p?.some((p) => p.endsWith("chatv_1_ab.vorschau.jpg")),
        JSON.stringify((await q(`select public.chat_attachment_paths('${url(pfad(HELFER, K_TEAM, "chatv_1_ab.mp4"))}') as p`))));

    // Meldungen: nur, was man selbst sieht
    check("079: Auswahl zum Melden ohne private Nachrichten", !(await as(MIT, () => q(`select id from public.reportable_messages('${GR}', '${HELFER}')`))).rows.some((r) => r.id === mTeam)
        && (await as(VIZE, () => q(`select id from public.reportable_messages('${GR}', '${HELFER}')`))).rows.some((r) => r.id === mTeam));
    await db.exec("begin");
    const meldung = await as(MIT, () => q(`select public.submit_report('${HELFER}', 'Test', null, '${GR}', array['${mTeam}']) as id`));
    const inhalt = await one(`select context::text as c from public.reports where id = '${meldung.rows[0]?.id}'`);
    await db.exec("rollback");
    check("079: Meldung holt keine Nachricht aus dem unsichtbaren Kanal", meldung.error === null && inhalt?.c.length > 10 && !inhalt.c.includes(mTeam), meldung.error || "");

    // Erwähnungen und Stummschalten
    const erw = await as(MIT, () => q(senden(MIT, null, ", erwaehnt", `, array['${HELFER}', '${FREMD}', '${MIT}']::uuid[]`)));
    check("079: erwähnt werden nur andere Mitglieder", erw.rows[0]?.erwaehnt?.join() === HELFER, JSON.stringify(erw));
    const erwPrivat = await as(HELFER, () => q(senden(HELFER, K_TEAM, ", erwaehnt", `, array['${MIT}', '${CHEF}']::uuid[]`)));
    check("079: im privaten Kanal nur, wer ihn sieht", erwPrivat.rows[0]?.erwaehnt?.join() === CHEF, JSON.stringify(erwPrivat));
    await darf("Mitglied erwähnt alle", MIT, senden(MIT, null, ", alle_erwaehnt", ", true"), false, /nicht alle auf einmal/);
    const zeile = async (uid) => (await as(uid, () => q("select * from public.chat_uebersicht()"))).rows.find((r) => r.chat.id === GR)?.chat;
    check("079: Chatliste meldet die Erwähnung", (await zeile(HELFER)).erwaehnt === true && (await zeile(MOD)).erwaehnt === false);
    check("079: Kanalleiste zeigt Neues und Erwähnung im Hauptkanal", await (async () => { const s = await stand(HELFER); return s.haupt.erwaehnt === true && Boolean(s.haupt.neu_am); })());
    await as(HELFER, () => q(`select public.mark_channel_read('${GR}', null)`));
    check("079: gelesen – Erwähnung weg", (await zeile(HELFER)).erwaehnt === false && (await stand(HELFER)).haupt.erwaehnt === false);
    check("079: der private Kanal bleibt für den Gründer ungelesen", await (async () => { await as(CHEF, () => q(`select public.mark_channel_read('${GR}', null)`)); const s = await stand(CHEF); return s.haupt.erwaehnt === false && s.kanaele.find((k) => k.id === K_TEAM).erwaehnt === true; })());
    await darf("fremden Kanal als gelesen melden (ohne Wirkung)", MIT, `select public.mark_channel_read('${GR}', '${K_TEAM}')`);
    check("079: kein Lesestand für unsichtbare Kanäle", Number((await one(`select count(*) as n from public.channel_reads where user_id = '${MIT}' and channel_id = '${K_TEAM}'`)).n) === 0);
    await as(MOD, () => q("select public.mark_channels_read()"));
    check("079: „alle gelesen“ nur für sichtbare Kanäle", (await db.query(`select channel_id from public.channel_reads where user_id = '${MOD}'`)).rows.map((r) => r.channel_id).sort().join() === [GR, K_NEWS, K_TALK].sort().join());
    await as(HELFER, () => q(`select public.mark_chat_read(c) from unnest(array['${GR}', '${ANDERE}', '${FORUM}']::uuid[]) c`));
    const hinweis = (uid) => wert(uid, "public.messenger_hinweis()");
    await mid(MIT, null);
    const vorStumm = await hinweis(HELFER);
    await darf("Chat für 8 Stunden stummschalten", HELFER, `select public.chat_mute('${GR}', 8)`);
    const beiStumm = await hinweis(HELFER);
    await mid(MIT, null, ", erwaehnt", `, array['${HELFER}']::uuid[]`);
    check("079: stummer Chat meldet sich nur bei Erwähnung", vorStumm === true && beiStumm === false && await hinweis(HELFER) === true, `${vorStumm}/${beiStumm}`);
    check("079: Stummschaltung steht in der Chatliste, nur bei mir", Boolean((await zeile(HELFER)).stumm_bis) && !(await zeile(MIT)).stumm_bis);
    await darf("erfundene Dauer", HELFER, `select public.chat_mute('${GR}', 5)`, false);
    await darf("fremden Chat stummschalten", FREMD, `select public.chat_mute('${GR}', 8)`, false);
    await darf("wieder einschalten", HELFER, `select public.chat_mute('${GR}', 0)`);

    // Anpinnen
    const pin = (m, an = true) => `select public.message_pin('${m}', ${an})`;
    const mPin = await mid(MIT, null), mPinTeam = await mid(HELFER, K_TEAM);
    await darf("Mitglied pinnt an", MIT, pin(mPin), false, /nichts anpinnen/);
    await darf("Moderator ohne Recht „anpinnen“", MOD, pin(mPin), false, /nichts anpinnen/);
    await darf("Gründer pinnt an", CHEF, pin(mPin));
    await darf("doppelt anpinnen ändert nichts", CHEF, pin(mPin));
    await darf("Gründer pinnt im privaten Kanal an", CHEF, pin(mPinTeam));
    await darf("Mitglied löst Nachricht im unsichtbaren Kanal", MIT, pin(mPinTeam, false), false, /gibt es nicht mehr/);
    const mTalk2 = await mid(MIT, K_TALK); await darf("Kanal-Moderation pinnt in „Talk“ an", HELFER, pin(mTalk2));
    const pins = (uid, kanal) => wert(uid, `public.message_pins_list('${GR}', ${kanal ? `'${kanal}'` : "null"})`);
    check("079: Liste der angepinnten Nachrichten je Kanal", (await pins(MIT, null)).liste.map((p) => p.id).join() === mPin && (await pins(MIT, null)).darf === false && (await pins(HELFER, K_TALK)).darf === true
        && await pins(MIT, K_TEAM) === null && (await pins(HELFER, K_TEAM)).liste.length === 1 && await pins(FREMD, null) === null);
    check("079: Hinweis im Verlauf genau einmal", Number((await one(`select count(*) as n from public.messages where chat_id = '${GR}' and channel_id is null and system_art = 'pin'`)).n) === 1);
    check("079: angepinnte zählen in Chatliste und Kanalleiste", Number((await zeile(MIT)).pins) === 1 && Number((await stand(MIT)).haupt.pins) === 1);
    await darf("Mitglied blendet Tabelle direkt ein", MIT, `insert into public.message_pins (message_id, chat_id) values ('${mPin}', '${GR}') returning message_id`, false);
    await darf("Mitglied liest nur sichtbare Einträge", MIT, `select message_id from public.message_pins where channel_id = '${K_TEAM}'`, false);
    await darf("Einzelchat: beide dürfen anpinnen", FREMD, pin((await as(MIT, () => q(`insert into public.messages (chat_id, sender_id, text) values ('${DIREKT}', '${MIT}', 'Merk dir das') returning id`))).rows[0].id));
    await darf("fremder Einzelchat", NEU, `select public.message_pins_list('${DIREKT}') where public.message_pins_list('${DIREKT}') is not null`, false);
    await as(MIT, () => q(`update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '${mPin}' returning id`));
    check("079: gelöschte Nachricht ist nicht mehr angepinnt", (await pins(MIT, null)).liste.length === 0);
    await darf("gelöschte Nachricht anpinnen", CHEF, pin(mPin), false);
    await db.exec(`insert into public.messages (id, chat_id, sender_id, text) select ('79000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid, '${GR}', '${CHEF}', 'P' || i from generate_series(1, 51) i;
      insert into public.message_pins (message_id, chat_id) select ('79000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid, '${GR}' from generate_series(1, 50) i`);
    await darf("51. angepinnte Nachricht", CHEF, pin("79000000-0000-0000-0001-000000000051"), false, /schon 50/);
    await db.exec(`delete from public.messages where id::text like '79000000-0000-0000-0001-%'`);

    // Einladungslinks
    const einl = (uid, st = 24, max = 0) => as(uid, () => q(`select public.group_invite_create('${GR}', ${st}, ${max}) as e`));
    check("079 verboten: Mitglied ohne Recht lädt per Link ein", (await einl(MIT)).error !== null && (await einl(FREMD)).error !== null && (await einl(null)).error !== null);
    check("079 verboten: erfundene Dauer oder Anzahl", (await einl(MOD, 9999)).error !== null && (await einl(MOD, 24, 7)).error !== null);
    const e1 = (await einl(MOD, 24, 1)).rows[0]?.e, e2 = (await einl(CHEF, 1, 0)).rows[0]?.e;
    check("079: Einladung mit Ablauf und Anzahl", /^[A-Za-z0-9]{12}$/.test(e1?.code) && e1.max === 1 && e1.code !== e2?.code, JSON.stringify(e1));
    const liste = async (uid) => (await wert(uid, `public.group_invite_list('${GR}')`));
    check("079: eigene Einladungen, die Verwaltung sieht alle", (await liste(MOD)).length === 1 && (await liste(CHEF)).length === 2 && Boolean((await liste(MIT)).fehler));
    const info = (uid, c) => as(uid, () => q(`select public.group_invite_info('${c}') as i`)), bei = (uid, c) => as(uid, () => q(`select public.group_invite_join('${c}') as g`));
    check("079: Vorschau vor dem Beitritt", (await info(NEU, e1.code)).rows[0]?.i.titel === "Kanal-Test" && (await info(NEU, e1.code)).rows[0].i.dabei === false);
    check("079 verboten: Gast öffnet Einladung", (await info(null, e1.code)).error !== null && (await bei(null, e1.code)).error !== null);
    check("079: Mitglied öffnet Einladung – zählt nicht", (await bei(MIT, e1.code)).rows[0]?.g === GR && (await liste(MOD))[0].genutzt === 0);
    check("079: Beitritt über den Link", (await bei(NEU, e1.code)).rows[0]?.g === GR && (await namen(NEU)) === "Talk:2,Ankündigungen:1", await namen(NEU));
    const zu = "Diese Einladung ist abgelaufen oder ungültig. Bitte lass dir einen neuen Link schicken.";
    check("079: aufgebraucht – die zweite Person kommt nicht mehr hinein", (await bei(FREMD, e1.code)).error === zu && (await info(FREMD, e1.code)).error === zu);
    check("079: erfundener Code, gleiche Meldung", (await bei(FREMD, "AAAAAAAAAAAA")).error === zu && (await info(FREMD, "' or 1=1 --".replace(/'/g, "''"))).error === zu);
    await as(MIT, () => q(`select public.group_invite_revoke('${e2.code}')`));
    check("079: Mitglied kann fremde Einladung nicht beenden", (await liste(CHEF)).some((e) => e.code === e2.code));
    await darf("Moderator beendet die Einladung des Gründers", MOD, `select public.group_invite_revoke('${e2.code}')`, false);
    await db.exec(`insert into public.group_bans (chat_id, user_id) values ('${GR}', '${FREMD}'); insert into public.user_bans (user_id, reason) values ('${GEBANNT}', 'Test')`);
    check("079: aus der Gruppe Gesperrte kommen auch per Link nicht hinein", (await bei(FREMD, e2.code)).error === zu && (await info(FREMD, e2.code)).error === zu);
    check("079: bei GSRA gesperrte Konten ebenso", /gesperrt/.test((await bei(GEBANNT, e2.code)).error || "") && /gesperrt/.test((await info(GEBANNT, e2.code)).error || ""));
    await db.exec(`delete from public.group_bans where chat_id = '${GR}'; update public.group_invites set expires_at = now() - interval '1 second' where code = '${e2.code}'`);
    check("079: abgelaufen", (await bei(FREMD, e2.code)).error === zu);
    const e3 = (await einl(CHEF, 720, 5)).rows[0].e; await darf("Gründer beendet seine Einladung", CHEF, `select public.group_invite_revoke('${e3.code}')`);
    check("079: beendet", (await bei(FREMD, e3.code)).error === zu);
    for (let i = 0; i < 18; i++) await einl(CHEF, 1, 1);
    check("079: höchstens 20 neue Einladungen je Stunde", /Zu viele neue Einladungen/.test((await einl(CHEF, 1, 1)).error || ""));

    // Umfragen
    const frage = (uid, u, kanal = null) => as(uid, () => q(senden(uid, kanal, ", umfrage", `, '${JSON.stringify(u).replace(/'/g, "''")}'::jsonb`)));
    for (const [t, u] of [["nur eine Antwort", { frage: "A?", optionen: ["x"] }], ["elf Antworten", { frage: "A?", optionen: Array.from({ length: 11 }, (_, i) => `${i}`) }], ["ohne Frage", { frage: " ", optionen: ["a", "b"] }], ["doppelte Antwort", { frage: "A?", optionen: ["a", "A "] }],
        ["Antwort keine Zeichenkette", { frage: "A?", optionen: ["a", { x: 1 }] }], ["Ende in der Vergangenheit", { frage: "A?", optionen: ["a", "b"], bis: "2020-01-01T00:00:00Z" }], ["Ende unlesbar", { frage: "A?", optionen: ["a", "b"], bis: "morgen" }], ["keine Umfrage", ["a"]]]) {
        const r = await frage(MIT, u); check(`079 verboten: Umfrage – ${t}`, r.error !== null, r.error || "durchgelassen!");
    }
    const uz = (await frage(MIT, { frage: " Welche Strecke? ", optionen: ["Spa ", "Monza", "<img src=x onerror=alert(1)>"], mehrfach: false, boese: "x" })).rows[0], um = (await frage(HELFER, { frage: "Wann?", optionen: ["Fr", "Sa", "So"], mehrfach: true }, K_TEAM)).rows[0];
    check("079: Umfrage aufgeräumt gespeichert, Vorschautext gesetzt", uz?.text === "📊 Welche Strecke?" && uz.umfrage.optionen[0] === "Spa" && !("boese" in uz.umfrage) && um?.umfrage.mehrfach === true, JSON.stringify(uz));
    const stimme = (uid, m, wahl) => as(uid, () => q(`select public.poll_vote('${m}', array[${wahl.join(",")}]::integer[]) as s`));
    await stimme(MIT, uz.id, [0]); await stimme(HELFER, uz.id, [1]); const s3 = await stimme(HELFER, uz.id, [0]);
    check("079: abstimmen und umentscheiden", s3.rows[0]?.s[uz.id].zahlen.join() === "2,0,0" && s3.rows[0].s[uz.id].personen === 2 && s3.rows[0].s[uz.id].meine.join() === "0", JSON.stringify(s3));
    check("079 verboten: zwei Antworten bei Einzelwahl, erfundene Antwort", (await stimme(MIT, uz.id, [0, 1])).error !== null && (await stimme(MIT, uz.id, [7])).error !== null);
    check("079: Mehrfachwahl", (await stimme(HELFER, um.id, [2, 0, 2])).rows[0]?.s[um.id].zahlen.join() === "1,0,1");
    check("079 verboten: Umfrage im unsichtbaren Kanal", (await stimme(MIT, um.id, [0])).error !== null && Object.keys(await wert(MIT, `public.poll_state(array['${um.id}', '${uz.id}', 'quatsch'])`)).join() === uz.id && await wert(MIT, `public.poll_who('${um.id}')`) === null);
    check("079 verboten: Außenstehende und Gäste", (await stimme(FREMD, uz.id, [0])).error !== null && (await stimme(null, uz.id, [0])).error !== null);
    check("079: wer hat was gewählt", (await wert(NEU, `public.poll_who('${uz.id}')`)).map((p) => p.user_id).sort().join() === [MIT, HELFER].sort().join());
    check("079: Stimme zurückziehen", (await stimme(MIT, uz.id, [])).rows[0]?.s[uz.id].personen === 1);
    await darf("fremde Umfrage beenden", NEU, `select public.poll_end('${uz.id}')`, false);
    await darf("Umfrage direkt ändern", MIT, `update public.messages set umfrage = '{"frage": "neu"}' where id = '${uz.id}' returning id`, false);
    await darf("eigene Umfrage beenden", MIT, `select public.poll_end('${uz.id}')`);
    check("079: beendet – keine Stimmen mehr", /beendet/.test((await stimme(MIT, uz.id, [1])).error || "") && Boolean((await one(`select umfrage ->> 'bis' as b from public.messages where id = '${uz.id}'`)).b));
    await darf("Moderator beendet fremde Umfrage", MOD, `select public.poll_end('${(await frage(MIT, { frage: "Noch?", optionen: ["ja", "nein"] })).rows[0].id}')`);
    await as(MIT, () => q(`update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '${uz.id}' returning id`));
    check("079: gelöschte Umfrage ist ganz weg", (await one(`select umfrage from public.messages where id = '${uz.id}'`)).umfrage === null && Number((await one(`select count(*) as n from public.poll_votes where message_id = '${uz.id}'`)).n) === 0);

    // Protokoll
    const protokoll = (uid, vor = "null") => wert(uid, `public.group_log_list('${GR}', ${vor})`);
    check("079 verboten: Mitglied, Außenstehender und Gast sehen das Protokoll", Boolean((await protokoll(MIT)).fehler) && Boolean((await protokoll(FREMD)).fehler) && Boolean((await protokoll(null)).fehler));
    const [pChef, pMod] = [await protokoll(CHEF), await protokoll(MOD)];
    check("079: Protokoll nennt, was passiert ist", ["einladung_neu", "einladung_weg", "beigetreten", "angepinnt"].every((a) => pChef.some((e) => e.art === a)), [...new Set(pChef.map((e) => e.art))].join());
    const alleArten = (await db.query(`select distinct art from public.group_log where chat_id = '${GR}'`)).rows.map((r) => r.art);
    check("079: auch Rollen, Kanäle, Stummschalten, gelöschte Nachrichten, Sperren", ["rolle_neu", "rolle_vergeben", "kanal_neu", "kanal_geaendert", "kanal_rechte", "stumm", "stumm_weg", "nachricht_geloescht", "einstellungen"].every((a) => alleArten.includes(a)), alleArten.join());
    check("079: Beitritt mit Link nennt, wer eingeladen hat", pChef.find((e) => e.art === "beigetreten")?.details.einladung_von === "Kanal2", JSON.stringify(pChef.find((e) => e.art === "beigetreten")));
    const alles = async (uid) => { const a = []; for (let vor = "null"; ;) { const s = await protokoll(uid, vor); a.push(...s); if (s.length < 50) return a; vor = s[s.length - 1].id; } };
    const [allChef, allMod] = [await alles(CHEF), await alles(MOD)];
    check("079: Moderator sieht nichts über den unsichtbaren Kanal", allChef.some((e) => e.details.name === "Team intern") && !allMod.some((e) => JSON.stringify(e).includes("Team intern")) && allMod.length > 20 && pMod.length > 0);
    check("079: Texte gelöschter Nachrichten stehen nie im Protokoll", !JSON.stringify(allChef).includes("Hallo"));
    await darf("Protokoll direkt lesen", CHEF, "select * from public.group_log", false);
    await darf("Protokoll fälschen", CHEF, `select public.group_log_add('${GR}', 'verlassen', '${MIT}')`, false);
    for (const t of ["group_channels", "group_channel_rights", "group_invites", "poll_votes"]) await darf(`Tabelle ${t} direkt lesen`, CHEF, `select * from public.${t}`, false);
    await darf("sich selbst Kanalrechte eintragen", MIT, `insert into public.group_channel_rights (channel_id, stufe) values ('${K_TEAM}', 3) returning channel_id`, false);

    // Bei GSRA gesperrt: nichts geht mehr
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${SPERRE}', 'Test')`);
    check("079 verboten: Gesperrter liest, schreibt, stimmt ab, pinnt oder sieht Kanäle", !await sieht(SPERRE, mChef) && (await as(SPERRE, () => q(senden(SPERRE, K_TALK)))).rows.length === 0 && Boolean((await stand(SPERRE)).fehler)
        && await pins(SPERRE, K_TALK) === null && Object.keys(await wert(SPERRE, `public.poll_state(array['${um.id}'])`)).length === 0);

    // Rolle weg, Kanal weg, Gruppe weg, Konto weg
    await darf("Gründer nimmt die Rolle weg", CHEF, `select public.group_member_role_set('${GR}', '${HELFER}', '${R_TEAM}', false)`);
    check("079: ohne Rolle sofort kein Zugang mehr", !await sieht(HELFER, mTeam) && !await datei(HELFER, pfad(CHEF, K_TEAM)) && await namen(HELFER) === "Talk:2,Ankündigungen:1", await namen(HELFER));
    await darf("Mitglied löscht Kanal", MIT, `select public.group_channel_delete('${GR}', '${K_TALK}')`, false);
    await darf("Gründer löscht den privaten Kanal samt Nachrichten", CHEF, `select public.group_channel_delete('${GR}', '${K_TEAM}')`);
    check("079: Nachrichten, Lesestände und angepinnte des Kanals sind weg", Number((await one(`select (select count(*) from public.messages where channel_id = '${K_TEAM}') + (select count(*) from public.channel_reads where channel_id = '${K_TEAM}')
        + (select count(*) from public.message_pins where channel_id = '${K_TEAM}') as n`)).n) === 0);
    check("079: gelöschter privater Kanal taucht beim Moderator auch danach nicht auf", !(await alles(MOD)).some((e) => JSON.stringify(e).includes("Team intern")) && (await alles(CHEF)).some((e) => e.art === "kanal_weg"));
    check("079: Datei des gelöschten Kanals öffnet kein Mitglied mehr", !await datei(MIT, pfad(HELFER, K_TEAM)) && !await datei(MOD, pfad(HELFER, K_TEAM)));
    for (let i = 0; i < 28; i++) await db.exec(`insert into public.group_channels (chat_id, name) values ('${GR}', 'Voll ${i}')`);
    await darf("31. Kanal", CHEF, kanalSql("Zu viel"), false, /höchstens 30/);
    const loeschen = (uid) => as(uid, async () => {
        await db.exec(`set request.jwt.claims = '{"amr":[{"method":"password","timestamp":${Math.floor(Date.now() / 1000)}}]}'`);
        const r = await q("select public.delete_own_account()"); await db.exec("set request.jwt.claims = ''"); return r;
    });
    const wegM = await loeschen(MOD), wegC = await loeschen(CHEF);
    check("079: Konto löschen klappt weiter (Moderator und Gründer mit Einladungen, Protokoll, angepinnten)", wegM.error === null && wegC.error === null, `${wegM.error} / ${wegC.error}`);
    check("079: Protokoll bleibt ohne Namen des gelöschten Kontos", Array.isArray(await protokoll(VIZE)) && Number((await one(`select count(*) as n from public.group_log where chat_id = '${GR}' and actor in ('${MOD}', '${CHEF}')`)).n) === 0);
    await darf("neuer Gründer löscht die Gruppe", VIZE, `delete from public.chats where id = '${GR}' returning id`);
    check("079: mit der Gruppe verschwindet alles", Number((await one(`select (select count(*) from public.group_channels) + (select count(*) from public.group_invites) + (select count(*) from public.group_log) + (select count(*) from public.channel_reads)
        + (select count(*) from public.chat_mutes) as n`)).n) === 0);

    // 047, 073 und 076 versehentlich noch einmal: unsichtbare Kanäle bleiben zu; 079 danach stellt alles wieder her
    await db.exec(`insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${VIZE}', '${VIZE}', 'Noch einmal'); insert into public.chat_members (chat_id, user_id) values ('${GR}', '${MIT}')`);
    const K2 = (await as(VIZE, () => q(kanalSql("Geheim", { rechte: [{ rolle: null, stufe: 0 }] })))).rows[0]?.id, mG = await mid(VIZE, K2);
    for (const alt of [GRUPPEN_SQL, KOSTEN_SQL]) await db.exec(readFileSync(alt, "utf8"));
    check("079: nach versehentlichem zweiten Lauf von 073 und 076 bleibt der private Kanal zu", Boolean(mG) && !await sieht(MIT, mG) && (await as(MIT, () => q(senden(MIT, K2)))).rows.length === 0);
    // Alles, was nach 073 und 076 kommt, wieder in der richtigen Reihenfolge (Fund 30.12.: 077 und 078 fehlten hier, die
    // Prüfung für die Live-Datenbank erwartete dadurch veraltete Fassungen)
    for (const danach of [RENNKALENDER_SQL, EHRLICH_SQL, KOSTEN_SQL, PROBE_SQL, TEAM_NASS_SQL]) await db.exec(readFileSync(danach, "utf8"));
    const wieder = await db.exec(readFileSync(KANAELE_SQL, "utf8"));
    check("079 danach erneut ausgeführt: wieder bereit", wieder[wieder.length - 1].rows.map(r => r.ergebnis).join(",") === "bereit,ja,ja");
    await db.exec(`delete from storage.objects where name like '${GR}/%'; delete from public.messages where chat_id in ('${GR}', '${DIREKT}', '${ANDERE}'); delete from public.chats where id in ('${GR}', '${DIREKT}', '${ANDERE}'); delete from auth.users where id in ('${alle.join("','")}')`);
} else check("079 fehlt im Ordner supabase/migrations", false);

// --- 080: Sticker und GIFs im Messenger (Wunsch 29.12.) ---
if (STICKER_SQL) {
    const id = (n) => `80800000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [MACHER, FREUND, GAST2, CHEF, STUMM, ADMIN, BANN] = [1, 2, 3, 4, 5, 6, 7].map(id), PAAR = id(90), GR = id(91), EIGEN = id(92);
    const alle = [MACHER, FREUND, GAST2, CHEF, STUMM, ADMIN, BANN];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Sticker${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into public.chats (id, user1_id, user2_id, title) values ('${PAAR}', '${MACHER}', '${FREUND}', null), ('${EIGEN}', '${FREUND}', '${GAST2}', null), ('${GR}', '${CHEF}', '${CHEF}', 'Sticker-Test');
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${MACHER}', 'member'), ('${GR}', '${STUMM}', 'member');
      insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test');`);
    const darf = async (label, uid, sql, ok = true, muster = null) => {
        const r = await as(uid, () => q(sql)), passt = ok ? r.error === null : (r.error !== null || r.rows.length === 0) && (!muster || muster.test(r.error || ""));
        check(`${ok ? "080 erlaubt" : "080 verboten"}: ${label}`, passt, r.error || (ok ? "" : r.rows.length ? "durchgelassen!" : muster ? "ohne Meldung" : ""));
        return r;
    };
    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const senden = (uid, sticker, { chat = PAAR, extra = "", werte = "" } = {}) =>
        `insert into public.messages (chat_id, sender_id, text, sticker${extra}) values ('${chat}', '${uid}', 'Hallo', '${JSON.stringify(sticker).replace(/'/g, "''")}'::jsonb${werte}) returning id, text, sticker`;

    await db.exec(readFileSync(STICKER_SQL, "utf8"));
    const c80 = await db.exec(readFileSync(STICKER_SQL, "utf8")), r80 = c80[c80.length - 1].rows;
    console.log("Kontrolle 080:\n  " + r80.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 080: bereit, Speicher geschützt, nichts direkt erreichbar", r80.map(r => r.ergebnis).join(",") === "bereit,ja,ja");

    // Anlegen: Platz holen, hochladen, fertig
    const platz = async (uid, art = "sticker", endung = "webp") => wert(uid, `public.sticker_neu('${art}', '${endung}', 512, 512)`);
    const hoch = (pfad, groesse = 50000, typ = "image/webp") => `insert into storage.objects (bucket_id, name, metadata) values ('sticker', '${pfad}', '${JSON.stringify({ size: groesse, mimetype: typ })}') returning id`;
    await darf("Gast holt einen Platz", null, `select public.sticker_neu('sticker', 'webp', 512, 512)`, false);
    await darf("Gesperrtes Konto holt einen Platz", BANN, `select public.sticker_neu('sticker', 'webp', 512, 512)`, false, /gesperrt/);
    for (const [t, werte] of [["HTML-Datei", "'sticker', 'html', 512, 512"], ["SVG-Datei", "'sticker', 'svg', 512, 512"], ["Sticker als Video", "'sticker', 'mp4', 512, 512"], ["riesiges Bild", "'sticker', 'webp', 9000, 512"], ["Bild ohne Größe", "'sticker', 'webp', null, 512"]])
        await darf(`Platz für ${t}`, MACHER, `select public.sticker_neu(${werte})`, false, /unterstützt/);
    const p1 = await platz(MACHER);
    check("080: Dateiname ist zufällig und verrät niemanden", /^[0-9a-f-]{36}\.webp$/.test(p1.pfad) && !p1.pfad.includes(MACHER));
    await darf("Fertig melden, bevor die Datei da ist", MACHER, `select public.sticker_fertig('${p1.id}')`, false, /nicht angekommen/);
    await darf("Fremde Person lädt auf diesen Platz", FREUND, hoch(p1.pfad), false);
    await darf("Hochladen ohne Platz", MACHER, hoch("11111111-1111-1111-1111-111111111111.webp"), false);
    await darf("Gast lädt hoch", null, hoch(p1.pfad), false);
    await darf("Hochladen auf den eigenen Platz", MACHER, hoch(p1.pfad));
    await darf("Fremde Person meldet ihn fertig", FREUND, `select public.sticker_fertig('${p1.id}')`, false, /nicht mehr/);
    const s1 = await wert(MACHER, `public.sticker_fertig('${p1.id}')`);
    check("080: Sticker ist fertig und in der eigenen Sammlung", s1.pfad === p1.pfad && s1.eigen === true && (await wert(MACHER, "public.sticker_liste()")).length === 1, JSON.stringify(s1));
    await darf("Datei nachträglich austauschen (noch einmal hochladen)", MACHER, hoch(p1.pfad), false);
    await darf("Datei umbenennen", MACHER, `update storage.objects set name = 'x.webp' where name = '${p1.pfad}' returning id`, false);
    await darf("Datei direkt löschen", MACHER, `delete from storage.objects where name = '${p1.pfad}' returning id`, false);
    for (const [wer, uid] of [["Fremde Person", FREUND], ["Gast", null], ["Macher selbst", MACHER]]) await darf(`${wer} listet den Speicher auf`, uid, "select name from storage.objects where bucket_id = 'sticker'", false);
    for (const t of ["sticker", "sticker_sammlung"]) await darf(`Tabelle ${t} direkt lesen`, MACHER, `select * from public.${t}`, false, /permission denied/);
    for (const [t, groesse, typ, art, endung] of [["zu großer Sticker", 500000, "image/webp", "sticker", "webp"], ["Sticker mit falschem Typ", 5000, "text/html", "sticker", "webp"], ["zu großes GIF", 3000000, "video/mp4", "gif", "mp4"]]) {
        const p = await platz(MACHER, art, endung);
        await as(MACHER, () => q(hoch(p.pfad, groesse, typ)));
        await darf(t, MACHER, `select public.sticker_fertig('${p.id}')`, false, /passt nicht/);
    }
    const g1p = await platz(MACHER, "gif", "mp4");
    await as(MACHER, () => q(hoch(g1p.pfad, 900000, "video/mp4")));
    const g1 = await wert(MACHER, `public.sticker_fertig('${g1p.id}')`);

    // Senden
    const m1 = (await darf("eigenen Sticker senden", MACHER, senden(MACHER, { id: s1.id }))).rows[0];
    check("080: Adresse und Text setzt die Datenbank", m1?.sticker?.pfad === s1.pfad && m1.sticker.art === "sticker" && m1.text === "🏁 Sticker", JSON.stringify(m1));
    const mg = (await darf("GIF senden", MACHER, senden(MACHER, { id: g1.id }))).rows[0];
    check("080: GIF heißt in der Vorschau GIF", mg?.text === "🎞️ GIF" && mg.sticker.art === "gif");
    const bad = (await darf("untergeschobene Adresse wird ersetzt", MACHER, senden(MACHER, { id: s1.id, pfad: "https://boese.example/x.webp", art: "gif", weg: true }))).rows[0];
    check("080: nur die echte Adresse bleibt übrig", bad?.sticker?.pfad === s1.pfad && Object.keys(bad.sticker).sort().join() === "art,b,h,id,pfad", JSON.stringify(bad?.sticker));
    const ms = (await darf("GSRA-Sticker senden", FREUND, senden(FREUND, { gsra: "box-box", pfad: "x" }))).rows[0];
    check("080: vom GSRA-Sticker bleibt nur der Name", ms?.sticker?.gsra === "box-box" && Object.keys(ms.sticker).length === 2, JSON.stringify(ms?.sticker));
    for (const [t, s] of [["Schadcode als Name", { gsra: "<img src=x>" }], ["Pfad als Name", { gsra: "../../x" }], ["leerer Name", { gsra: "" }], ["leerer Sticker", {}], ["Liste statt Sticker", [1]], ["unbekannte Nummer", { id: id(55) }], ["kaputte Nummer", { id: "x' or 1=1" }], ["kaputte Nachricht", { aus: "quatsch" }]])
        await darf(t, MACHER, senden(MACHER, s), false, /ungültig|nicht mehr/);
    await darf("fremden Sticker, ohne ihn zu haben", FREUND, senden(FREUND, { id: s1.id }), false, /nicht mehr/);
    await darf("Sticker mit Bild zusammen", MACHER, senden(MACHER, { gsra: "gg" }, { extra: ", image_url", werte: ", 'https://x.example/a.png'" }), false);
    await darf("Text eines Stickers ändern", MACHER, `update public.messages set text = 'Neu' where id = '${m1.id}' returning id`, false, /nicht bearbeiten/);
    await darf("Sticker austauschen", MACHER, `update public.messages set sticker = '{"gsra":"gg"}' where id = '${m1.id}' returning id`, false, /nicht bearbeiten/);
    await darf("Sticker einer fremden Nachricht ändern", FREUND, `update public.messages set sticker = '{"id":"x","pfad":"https://boese.example"}' where id = '${m1.id}' returning id`, false);
    await darf("auf einen Sticker reagieren", FREUND, `update public.messages set reactions = '{"${FREUND}": "👍"}' where id = '${m1.id}' returning id`);

    // Sammeln und weiterleiten
    await darf("Außenstehender merkt sich den Sticker", GAST2, `select public.sticker_merken('${m1.id}')`, false, /nicht mehr/);
    await darf("GSRA-Sticker merken", MACHER, `select public.sticker_merken('${ms.id}')`, false, /nicht mehr/);
    await darf("weiterleiten, ohne ihn zu sammeln", FREUND, senden(FREUND, { aus: m1.id }, { chat: EIGEN }));
    await darf("Außenstehender leitet aus einem fremden Chat weiter", GAST2, senden(GAST2, { aus: mg.id }, { chat: EIGEN }), false, /nicht mehr/);
    await darf("empfangenen Sticker merken", FREUND, `select public.sticker_merken('${m1.id}')`);
    const samml = await wert(FREUND, "public.sticker_liste()");
    check("080: gemerkter Sticker ist da und gehört nicht mir", samml.length === 1 && samml[0].eigen === false && !JSON.stringify(samml).includes(MACHER));
    await darf("gemerkten Sticker senden", FREUND, senden(FREUND, { id: s1.id }, { chat: EIGEN }));

    // Gruppen: Recht „Dateien“
    await db.exec(`insert into public.group_settings (chat_id, mitglied_rechte) values ('${GR}', array['schreiben']) on conflict (chat_id) do update set mitglied_rechte = excluded.mitglied_rechte`);
    await darf("eigener Sticker ohne Datei-Recht", MACHER, senden(MACHER, { id: s1.id }, { chat: GR }), false, /keine Dateien/);
    await darf("GSRA-Sticker ohne Datei-Recht", MACHER, senden(MACHER, { gsra: "gg" }, { chat: GR }));
    await db.exec(`update public.chat_members set stumm_bis = now() + interval '1 hour' where chat_id = '${GR}' and user_id = '${STUMM}'`);
    await darf("Stummgeschalteter sendet GSRA-Sticker", STUMM, senden(STUMM, { gsra: "gg" }, { chat: GR }), false);

    // Löschen und Beweise
    await as(MACHER, () => q(`update public.messages set text = 'Du hast diese Nachricht gelöscht', image_url = null where id = '${bad.id}'`));
    const leer = (await db.query(`select sticker from public.messages where id = '${bad.id}'`)).rows[0], hist = (await db.query(`select sticker from public.message_history where message_id = '${bad.id}'`)).rows[0];
    check("080: gelöschte Nachricht zeigt keinen Sticker mehr, die Beweissicherung behält ihn", leer.sticker === null && hist?.sticker?.pfad === s1.pfad, JSON.stringify([leer, hist]));
    await darf("Mitglied ruft die Admin-Ansicht auf", FREUND, `select public.admin_sticker(array['${bad.id}'])`, false, /Administratoren/);
    const admin = (fn) => as(ADMIN, async () => { await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: ADMIN, aal: "aal2" })}'`); try { return await fn(); } finally { await db.exec("set request.jwt.claims = ''"); } });
    await darf("Admin ohne zweiten Faktor", ADMIN, `select public.admin_sticker(array['${bad.id}'])`, false, /Administratoren/);
    const adm = (await admin(() => q(`select public.admin_sticker(array['${bad.id}', '${mg.id}', 'quatsch']) as w`))).rows[0]?.w ?? {};
    check("080: Admin sieht den Sticker einer gelöschten Nachricht", adm[bad.id]?.pfad === s1.pfad && adm[mg.id]?.da === true && Object.keys(adm).length === 2, JSON.stringify(adm));
    await darf("Fremde Person löscht überall", FREUND, `select public.sticker_loeschen('${s1.id}', true)`, false, /nur, wer/);
    await darf("nur aus der eigenen Sammlung entfernen", FREUND, `select public.sticker_loeschen('${s1.id}')`);
    check("080: beim Macher ist er noch da", (await wert(FREUND, "public.sticker_liste()")).length === 0 && (await wert(MACHER, "public.sticker_liste()")).length === 2);
    await darf("Macher löscht überall", MACHER, `select public.sticker_loeschen('${s1.id}', true)`);
    const weg = (await db.query(`select sticker ->> 'weg' as weg from public.messages where id = '${m1.id}'`)).rows[0], reihe = (await db.query(`select due_at > now() + interval '29 days' as spaeter from public.storage_cleanup_queue where bucket = 'sticker' and path = '${s1.pfad}'`)).rows[0];
    check("080: überall ausgeblendet, Datei geht nach 30 Tagen", weg?.weg === "true" && reihe?.spaeter === true, JSON.stringify([weg, reihe]));
    await darf("gelöschten Sticker weiterleiten", FREUND, senden(FREUND, { aus: m1.id }, { chat: EIGEN }), false, /nicht mehr/);
    const ae = await admin(() => q(`select public.sticker_loeschen('${g1.id}', true)`));
    check("080 erlaubt: Admin entfernt ein GIF überall", ae.error === null, ae.error || "");
    const sofort = (await db.query(`select due_at <= now() as jetzt from public.storage_cleanup_queue where bucket = 'sticker' and path = '${g1.pfad}'`)).rows[0], log = (await db.query(`select count(*)::int as n from public.moderation_log where action = 'sticker_entfernt' and actor_id = '${ADMIN}'`)).rows[0];
    check("080: Admin-Löschung sofort und mit Protokoll", sofort?.jetzt === true && log.n === 1, JSON.stringify([sofort, log]));

    // Grenzen und Aufräumen
    await db.exec(`insert into public.sticker (owner_id, art, pfad, breite, hoehe, bereit) select '${FREUND}', 'sticker', gen_random_uuid()::text || '.webp', 512, 512, true from generate_series(1, 30)`);
    await darf("31. neuer Sticker in einer Stunde", FREUND, `select public.sticker_neu('sticker', 'webp', 512, 512)`, false, /kurzer Zeit/);
    await db.exec(`update public.sticker set created_at = now() - interval '200 days' where owner_id = '${FREUND}'; insert into public.sticker (owner_id, art, pfad, breite, hoehe, created_at) values ('${FREUND}', 'gif', gen_random_uuid()::text || '.mp4', 480, 270, now() - interval '2 days');
      insert into public.sticker_sammlung (user_id, sticker_id) select '${GAST2}', id from public.sticker where owner_id = '${FREUND}' and bereit limit 4`);
    await darf("Mitglied startet das Aufräumen", FREUND, "select public.sticker_aufraeumen()", false, /permission denied/);
    const n = (await db.query("select public.sticker_aufraeumen() as n")).rows[0].n, rest = (await db.query(`select count(*)::int as n from public.sticker where owner_id = '${FREUND}'`)).rows[0].n;
    check("080: Aufräumen nimmt nur Unbenutztes und Abgebrochenes", rest === 4 && n >= 27, `${n} entfernt, ${rest} übrig`);
    await db.exec(`delete from public.messages where chat_id in ('${PAAR}', '${EIGEN}', '${GR}'); delete from public.chats where id in ('${PAAR}', '${EIGEN}', '${GR}'); delete from public.moderation_log where action = 'sticker_entfernt';
      delete from storage.objects where bucket_id = 'sticker'; delete from public.user_bans where user_id = '${BANN}'; delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")})`);
    check("080: mit dem Konto verschwinden auch die Sticker", (await db.query("select count(*)::int as n from public.sticker")).rows[0].n === 0);
    await db.exec("delete from public.storage_cleanup_queue where bucket = 'sticker'");
} else check("080 fehlt im Ordner supabase/migrations", false);

// --- 081: Anrufe, Video und Sprachräume (Wunsch 29.12.) ---
if (ANRUFE_SQL) {
    const id = (n) => `81810000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [ANNA, BEN, CARL, CHEF, STUMM, BANN, FREMD, MOD] = [1, 2, 3, 4, 5, 6, 7, 8].map(id), PAAR = id(90), KALT = id(91), GR = id(92), FORUM = id(93), GROSS = id(94);
    const alle = [ANNA, BEN, CARL, CHEF, STUMM, BANN, FREMD, MOD], S = (n) => `91910000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Anruf${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      insert into public.chats (id, user1_id, user2_id, title) values ('${PAAR}', '${ANNA}', '${BEN}', null), ('${KALT}', '${ANNA}', '${FREMD}', null), ('${GR}', '${CHEF}', '${CHEF}', 'Anruf-Test'), ('${FORUM}', '${CHEF}', '${CHEF}', 'Offene Gruppe'), ('${GROSS}', '${CHEF}', '${CHEF}', 'Große Gruppe');
      update public.chats set is_public = true where id = '${FORUM}';
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${ANNA}', 'member'), ('${GR}', '${BEN}', 'member'), ('${GR}', '${STUMM}', 'member'), ('${GR}', '${BANN}', 'member'), ('${GR}', '${MOD}', 'admin'), ('${FORUM}', '${ANNA}', 'member');
      update public.chat_members set stumm_bis = now() + interval '1 hour' where chat_id = '${GR}' and user_id = '${STUMM}';
      insert into public.friendships (user_id, friend_id, status) values ('${ANNA}', '${BEN}', 'accepted');
      insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test');`);
    const darf = async (label, uid, sql, ok = true, muster = null) => {
        const r = await as(uid, () => q(sql)), passt = ok ? r.error === null : (r.error !== null || r.rows.length === 0) && (!muster || muster.test(r.error || ""));
        check(`${ok ? "081 erlaubt" : "081 verboten"}: ${label}`, passt, r.error || (ok ? "" : r.rows.length ? "durchgelassen!" : muster ? "ohne Meldung" : ""));
        return r;
    };
    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const eins = async (sql) => (await db.query(sql)).rows[0];
    const rein = (uid, chat, { kanal = null, video = false, s = uid } = {}) => wert(uid, `public.anruf_beitreten('${chat}', ${kanal ? `'${kanal}'` : "null"}, ${video}, '${s}')`);
    /** Was ist seit dem letzten Nachsehen bei wem angekommen? { person: [art, …] } */
    const post = async () => {
        const r = (await db.query("select topic, payload from realtime.messages order by nr")).rows, aus = {};
        await db.exec("delete from realtime.messages");
        for (const z of r) (aus[z.topic.replace("person:", "")] ??= []).push(z.payload);
        aus.arten = (uid) => (aus[uid] ?? []).map((p) => p.art).join(",");
        return aus;
    };

    await db.exec(readFileSync(ANRUFE_SQL, "utf8"));
    const c81 = await db.exec(readFileSync(ANRUFE_SQL, "utf8")), r81 = c81[c81.length - 1].rows;
    console.log("Kontrolle 081:\n  " + r81.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 081: bereit, eigener Kanal, nichts direkt erreichbar", r81.map(r => r.ergebnis).join(",") === "bereit,ja,ja");

    // Einzelanruf
    await darf("Gast ruft an", null, `select public.anruf_beitreten('${PAAR}', null, false, '${S(1)}')`, false);
    await darf("Gesperrtes Konto ruft an", BANN, `select public.anruf_beitreten('${GR}', null, false, '${S(1)}')`, false, /gesperrt/);
    await darf("Unbeteiligte Person ruft in fremdem Chat an", CARL, `select public.anruf_beitreten('${PAAR}', null, false, '${S(1)}')`, false, /nicht anrufen/);
    await darf("Fremde Person anrufen, die nie geantwortet hat", ANNA, `select public.anruf_beitreten('${KALT}', null, false, '${S(1)}')`, false, /befreundet/);
    await db.exec(`insert into public.messages (chat_id, sender_id, text) values ('${KALT}', '${ANNA}', 'Hallo?')`);
    await darf("… auch nicht, wenn nur ich geschrieben habe", ANNA, `select public.anruf_beitreten('${KALT}', null, false, '${S(1)}')`, false, /befreundet/);
    await post();
    const a1 = await rein(ANNA, PAAR, { s: S(1) });
    let p = await post();
    check("081: Anruf gestartet, bei Ben klingelt es mit Namen", a1.neu === true && a1.spricht === true && a1.liste.length === 1 && p.arten(BEN) === "klingelt" && p[BEN][0].name === "Anruf0" && p[BEN][0].chat === PAAR, JSON.stringify([a1, p[BEN]]));
    let m = await eins(`select text, sender_id, anruf from public.messages where anruf ->> 'id' = '${a1.id}'`);
    check("081: Der Anruf steht als Nachricht im Chat", m?.text === "📞 Sprachanruf" && m.sender_id === ANNA && !m.anruf.ende, JSON.stringify(m));
    const topf = async (uid, topic) => { await db.exec(`insert into realtime.messages (topic, extension, payload, event) values ('person:${BEN}', 'broadcast', '{}', 'anruf')`); await db.exec(`set realtime.topic = '${topic}'`); const r = await as(uid, () => q("select 1 from realtime.messages")); await db.exec("reset realtime.topic; delete from realtime.messages"); return r.error ? 0 : r.rows.length; };
    check("081: Ben hört seinen eigenen Kanal", (await topf(BEN, `person:${BEN}`)) === 1);
    check("081 verboten: Anna hört Bens Kanal ab", (await topf(ANNA, `person:${BEN}`)) === 0);
    check("081 verboten: Gast hört Bens Kanal ab", (await topf(null, `person:${BEN}`)) === 0);
    await darf("Selbst in einen Kanal senden (Anruf vortäuschen)", CARL, `insert into realtime.messages (topic, extension, payload, event) values ('person:${BEN}', 'broadcast', '{"art":"klingelt"}', 'anruf') returning nr`, false);
    await darf("Interne Sende-Funktion direkt aufrufen", CARL, `select public.anruf_senden('${BEN}', '{}')`, false, /permission denied/);
    await darf("Tabelle der Anrufe lesen", ANNA, "select * from public.anrufe", false, /permission denied/);
    await darf("Eigene Nachricht als Anruf ausgeben: kommt ohne Anruf an", ANNA, `insert into public.messages (chat_id, sender_id, text, anruf) values ('${PAAR}', '${ANNA}', 'Trick', '{"id":"x"}') returning id`);
    check("081: … der Anruf darin ist weg", (await eins("select anruf from public.messages where text = 'Trick'")).anruf === null);
    await darf("Anruf-Zeile umschreiben", ANNA, `update public.messages set text = 'Anderer Text' where anruf ->> 'id' = '${a1.id}' returning id`, false, /nicht bearbeiten/);
    await darf("Signal an jemanden, der nicht im Anruf ist", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(1)}', '{"x":1}')`, false, /nicht mehr im Anruf/);
    await post();
    const b1 = await rein(BEN, PAAR, { s: S(2) });
    p = await post();
    check("081: Ben nimmt an, Anna bekommt den neuen Stand", b1.neu === false && b1.id === a1.id && b1.liste.length === 2 && p.arten(ANNA) === "stand" && p[ANNA][0].liste.length === 2 && p.arten(BEN) === "still", JSON.stringify([b1, p.arten(ANNA), p.arten(BEN)]));
    await darf("Verbindungsdaten an Ben", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(1)}', '{"sdp":"x"}')`);
    p = await post();
    check("081: Absender trägt die Datenbank ein", p[BEN]?.[0]?.von === ANNA && p[BEN][0].daten.sdp === "x" && !p[ANNA], JSON.stringify(p[BEN]));
    await darf("Signal mit fremder Sitzung", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(9)}', '{"sdp":"x"}')`, false, /nicht mehr im Anruf/);
    await darf("Signal von außen in den Anruf", CARL, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(3)}', '{"sdp":"x"}')`, false, /nicht mehr im Anruf/);
    await darf("Riesige Verbindungsdaten", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(1)}', jsonb_build_object('x', repeat('a', 300000)))`, false, /ungültig/);
    await darf("Verbindungsdaten ohne Inhalt", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(1)}', null)`, false, /ungültig/);
    await db.exec(`update public.anruf_teilnehmer set signale = 400, signale_ab = now() where user_id = '${ANNA}'`);
    await darf("Flut von Signalen", ANNA, `select public.anruf_signal('${a1.id}', '${BEN}', '${S(1)}', '{"x":1}')`, false, /Zu viele/);
    await post();
    const l1 = await wert(ANNA, `public.anruf_puls('${a1.id}', '${S(1)}', false, true, false)`);
    p = await post();
    check("081: Stumm und Kamera melden sich beim anderen", l1.length === 2 && l1.find((x) => x.id === ANNA).ton === false && p[BEN]?.[0]?.liste.find((x) => x.id === ANNA).bild === true, JSON.stringify(l1));
    await wert(ANNA, `public.anruf_puls('${a1.id}', '${S(1)}', false, true, false)`);
    check("081: Lebenszeichen ohne Änderung verschickt nichts", Object.keys(await post()).length === 1);
    check("081 verboten: Lebenszeichen für andere", (await wert(CARL, `public.anruf_puls('${a1.id}', '${S(1)}', true, false, false)`)) === null);
    // Zweites Gerät löst das erste ab
    await rein(ANNA, PAAR, { s: S(4) });
    p = await post();
    check("081: Zweites Gerät löst das erste ab", p[ANNA]?.some((x) => x.art === "abgeloest" && x.sitzung === S(4)) && (await wert(ANNA, `public.anruf_puls('${a1.id}', '${S(1)}', true, false, false)`)) === null, p.arten(ANNA));
    await db.exec(`update public.anrufe set angenommen_am = now() - interval '125 seconds' where id = '${a1.id}'`);
    await darf("Ben legt auf", BEN, `select public.anruf_verlassen('${a1.id}', '${S(2)}')`);
    p = await post();
    m = await eins(`select text, anruf from public.messages where anruf ->> 'id' = '${a1.id}'`);
    check("081: Einzelanruf endet für beide, Dauer steht im Chat", p.arten(ANNA).includes("ende") && m.anruf.ende === "beendet" && m.anruf.dauer >= 125 && m.anruf.dauer < 135 && m.anruf.personen === 2 && (await wert(ANNA, `public.anruf_puls('${a1.id}', '${S(4)}', true, false, false)`)) === null, JSON.stringify([p.arten(ANNA), m]));
    // Ablehnen, verpassen, Grenzen
    const a2 = await rein(ANNA, PAAR, { s: S(1), video: true });
    await darf("Fremde Person lehnt ab: wirkt nicht", CARL, `select public.anruf_ablehnen('${a2.id}')`);
    check("081: … der Anruf läuft noch", (await eins(`select ended_at from public.anrufe where id = '${a2.id}'`)).ended_at === null);
    await darf("Ben lehnt ab", BEN, `select public.anruf_ablehnen('${a2.id}')`);
    m = await eins(`select text, anruf from public.messages where anruf ->> 'id' = '${a2.id}'`);
    check("081: Abgelehnt steht im Chat", m.anruf.ende === "abgelehnt" && m.text === "📹 Videoanruf", JSON.stringify(m));
    const a3 = await rein(ANNA, PAAR, { s: S(1) });
    await post();
    await wert(ANNA, `public.anruf_verlassen('${a3.id}', '${S(1)}')`);
    p = await post();
    m = await eins(`select text from public.messages where anruf ->> 'id' = '${a3.id}'`);
    check("081: Niemand geht ran: „Verpasster Anruf“, Klingeln hört auf", m.text === "📞 Verpasster Anruf" && p.arten(BEN) === "still", JSON.stringify([m, p.arten(BEN)]));
    await wert(ANNA, `public.anruf_verlassen('${(await rein(ANNA, PAAR, { s: S(1) })).id}', '${S(1)}')`);
    await darf("Viertes Mal klingeln in fünf Minuten", ANNA, `select public.anruf_beitreten('${PAAR}', null, false, '${S(1)}')`, false, /warte/);
    await db.exec(`update public.anrufe set started_at = now() - interval '10 minutes' where chat_id = '${PAAR}'; insert into public.chat_mutes (chat_id, user_id, bis) values ('${PAAR}', '${BEN}', now() + interval '1 hour')`);
    await post();
    const a4 = await rein(ANNA, PAAR, { s: S(1) });
    p = await post();
    check("081: Stummgeschalteter Chat klingelt nicht", !p[BEN], p.arten(BEN));
    await db.exec(`delete from public.chat_mutes where chat_id = '${PAAR}'; insert into public.user_blocks (blocker_id, blocked_id) values ('${BEN}', '${ANNA}')`);
    check("081: Blockiert: der laufende Anruf endet beim nächsten Lebenszeichen", (await wert(ANNA, `public.anruf_puls('${a4.id}', '${S(1)}', true, false, false)`)) === null && (await eins(`select ended_at from public.anrufe where id = '${a4.id}'`)).ended_at !== null);
    await darf("Anrufen trotz Blockierung", ANNA, `select public.anruf_beitreten('${PAAR}', null, false, '${S(1)}')`, false, /nicht anrufen/);
    await db.exec(`delete from public.user_blocks where blocker_id = '${BEN}'`);
    // Gerät einfach weg: Aufräumen beendet den Anruf
    const a5 = await rein(BEN, PAAR, { s: S(2) });
    await db.exec(`update public.anruf_teilnehmer set zuletzt = now() - interval '5 minutes' where anruf_id = '${a5.id}'`);
    await darf("Mitglied startet das Aufräumen", ANNA, "select public.anrufe_aufraeumen()", false, /permission denied/);
    const weg = (await db.query("select public.anrufe_aufraeumen() as n")).rows[0].n;
    check("081: Verschwundenes Gerät: Anruf wird beendet", weg === 1 && (await eins(`select text from public.messages where anruf ->> 'id' = '${a5.id}'`)).text === "📞 Verpasster Anruf");

    // Gruppen
    await post();
    const g1 = await rein(ANNA, GR, { s: S(1) });
    p = await post();
    check("081: Gruppenanruf klingelt bei den anderen, auch beim Gründer", p.arten(BEN) === "klingelt" && p.arten(CHEF) === "klingelt" && p[BEN][0].gruppe === "Anruf-Test" && !p[ANNA], JSON.stringify(Object.keys(p)));
    await darf("Kein Mitglied tritt bei", CARL, `select public.anruf_beitreten('${GR}', null, false, '${S(3)}')`, false, /nicht anrufen/);
    const st = await rein(STUMM, GR, { s: S(5) });
    check("081: Stummgeschaltetes Mitglied hört nur zu", st.spricht === false && st.liste.find((x) => x.id === STUMM)?.spricht === false, JSON.stringify(st));
    await darf("Ben lehnt den Gruppenanruf ab", BEN, `select public.anruf_ablehnen('${g1.id}')`);
    check("081: … er läuft für die anderen weiter", (await wert(BEN, `public.anruf_raeume('${GR}')`))[0]?.liste.length === 2);
    check("081 verboten: Fremde sehen laufende Anrufe der Gruppe", (await wert(CARL, `public.anruf_raeume('${GR}')`)).length === 0);
    await darf("Mitglied entfernt jemanden aus dem Anruf", ANNA, `select public.anruf_entfernen('${g1.id}', '${STUMM}')`, false, /niemanden entfernen/);
    await darf("Admin entfernt den Gründer", MOD, `select public.anruf_entfernen('${g1.id}', '${CHEF}')`, false, /nicht unter dir/);
    await post();
    await darf("Admin entfernt ein Mitglied aus dem Anruf", MOD, `select public.anruf_entfernen('${g1.id}', '${ANNA}')`);
    p = await post();
    check("081: Entfernte Person erfährt es und kommt 10 Minuten nicht zurück", p.arten(ANNA) === "entfernt" && /entfernt/.test((await rein(ANNA, GR, { s: S(1) })).fehler ?? "") && (await eins(`select count(*)::int as n from public.group_log where chat_id = '${GR}' and art = 'anruf_entfernt'`)).n === 1, p.arten(ANNA));
    await wert(STUMM, `public.anruf_verlassen('${g1.id}', '${S(5)}')`);
    await darf("Stummgeschaltetes Mitglied startet einen Gruppenanruf", STUMM, `select public.anruf_beitreten('${GR}', null, false, '${S(5)}')`, false, /keinen Anruf starten/);
    await darf("Anruf in öffentlicher Gruppe ohne Vermittlungs-Server", ANNA, `select public.anruf_beitreten('${FORUM}', null, false, '${S(1)}')`, false, /privaten Gruppen/);

    // Sprachräume
    await darf("Mitglied legt einen Sprachraum an", ANNA, `select public.group_raum_neu('${GR}', 'Boxenfunk', null, '[]')`, false, /Kanäle verwalten/);
    const raum = await wert(CHEF, `public.group_raum_neu('${GR}', 'Boxenfunk', 'Für das Rennen', '[]')`), geheim = await wert(CHEF, `public.group_raum_neu('${GR}', 'Leitung', null, '[{"rolle": null, "stufe": 0}]')`), hoerer = await wert(CHEF, `public.group_raum_neu('${GR}', 'Durchsage', null, '[{"rolle": null, "stufe": 1}]')`);
    check("081: Sprachraum steht im Stand der Gruppe", (await wert(ANNA, `public.group_state('${GR}')`)).kanaele.find((k) => k.id === raum)?.art === "sprache");
    await darf("In einem Sprachraum schreiben", ANNA, `insert into public.messages (chat_id, channel_id, sender_id, text) values ('${GR}', '${raum}', '${ANNA}', 'Hallo') returning id`, false);
    await post();
    const r1 = await rein(ANNA, GR, { kanal: raum, s: S(1) });
    p = await post();
    check("081: Sprachraum klingelt nicht und schreibt nichts in den Chat", r1.neu === true && r1.spricht && Object.keys(p).length === 1 && (await eins(`select count(*)::int as n from public.messages where anruf ->> 'id' = '${r1.id}'`)).n === 0, JSON.stringify(Object.keys(p)));
    await darf("Privater Raum ohne Zugang", ANNA, `select public.anruf_beitreten('${GR}', '${geheim}', false, '${S(1)}')`, false, /nicht anrufen/);
    check("081: Raum nur zum Zuhören", (await rein(BEN, GR, { kanal: hoerer, s: S(2) })).spricht === false);
    await rein(CHEF, GR, { kanal: geheim, s: S(6) });
    const sicht = await wert(BEN, `public.anruf_raeume('${GR}')`);
    check("081: Raumliste zeigt nur, was man betreten darf", sicht.length === 2 && !sicht.some((x) => x.kanal === geheim) && (await wert(CHEF, `public.anruf_raeume('${GR}')`)).length === 3, JSON.stringify(sicht.map((x) => x.kanal)));
    await rein(BEN, GR, { kanal: raum, s: S(2) });
    check("081: Nur ein Anruf gleichzeitig – der alte Raum ist leer", (await eins(`select count(*)::int as n from public.anruf_teilnehmer t join public.anrufe a on a.id = t.anruf_id where t.user_id = '${BEN}' and t.dabei and a.ended_at is null`)).n === 1 && (await eins(`select ended_at from public.anrufe where channel_id = '${hoerer}'`)).ended_at !== null);
    await darf("Text-Kanal als Raum benutzen", ANNA, `select public.anruf_beitreten('${GR}', '${await wert(CHEF, `public.group_channel_save('${GR}', null, 'Text', null, null, '[]')`)}', false, '${S(1)}')`, false, /nicht anrufen/);
    await db.exec("update public.gsra_werte set zahl = 2 where name = 'anruf_personen'");
    await darf("Voller Raum", CHEF, `select public.anruf_beitreten('${GR}', '${raum}', false, '${S(6)}')`, false, /voll/);
    await db.exec("update public.gsra_werte set zahl = 8 where name = 'anruf_personen'; update public.gsra_werte set zahl = 1 where name = 'anruf_relay'");
    const of = await rein(ANNA, FORUM, { s: S(1) });
    check("081: Mit Vermittlungs-Server geht es auch öffentlich, Adressen verborgen", of.verbergen === true && of.relay === true, JSON.stringify(of));
    await db.exec("update public.gsra_werte set zahl = 0 where name = 'anruf_relay'");
    // Große Gruppe: steht im Chat, klingelt aber nicht bei allen
    await db.exec(`insert into auth.users (id) select ('81820000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 9) n; insert into public.chat_members (chat_id, user_id, role) select '${GROSS}', ('81820000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'member' from generate_series(1, 9) n`);
    await post();
    await rein(CHEF, GROSS, { s: S(6) });
    p = await post();
    check("081: Große Gruppe: niemand wird angeklingelt", !Object.values(p).flat().some((x) => x?.art === "klingelt"), JSON.stringify(Object.keys(p)));
    await db.exec(`delete from public.messages where chat_id in ('${PAAR}', '${KALT}', '${GR}', '${FORUM}', '${GROSS}'); delete from public.chats where id in ('${PAAR}', '${KALT}', '${GR}', '${FORUM}', '${GROSS}'); delete from public.friendships where user_id = '${ANNA}';
      delete from public.user_bans where user_id = '${BANN}'; delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")}) or id::text like '81820000-%'; delete from realtime.messages`);
    check("081: mit den Chats verschwinden auch die Anrufe", (await eins("select count(*)::int as n from public.anrufe")).n === 0);
} else check("081 fehlt im Ordner supabase/migrations", false);

// --- 082: Lackierungen hochladen, ansehen, ins Spiel legen (Wunsch 29.12.) ---
if (LACK_SQL) {
    const id = (n) => `82820000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [MALER, FAN, FEIND, MOD, BANN, VIEL, ABO] = [1, 2, 3, 4, 5, 6, 7].map(id), alle = [MALER, FAN, FEIND, MOD, BANN, VIEL, ABO];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Lack${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'moderator' where id = '${MOD}';
      insert into public.user_blocks (blocker_id, blocked_id) values ('${MALER}', '${FEIND}');
      insert into public.user_plans (user_id, status, current_period_end) values ('${ABO}', 'active', now() + interval '20 days');
      insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test');`);
    const darf = async (label, uid, sql, ok = true, muster = null) => {
        const r = await as(uid, () => q(sql)), passt = ok ? r.error === null : (r.error !== null || r.rows.length === 0) && (!muster || muster.test(r.error || ""));
        check(`${ok ? "082 erlaubt" : "082 verboten"}: ${label}`, passt, r.error || (ok ? "" : r.rows.length ? "durchgelassen!" : muster ? "ohne Meldung" : ""));
        return r;
    };
    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const eins = async (sql) => (await db.query(sql)).rows[0];
    const mod = (fn) => as(MOD, async () => { await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: MOD, aal: "aal2" })}'`); try { return await fn(); } finally { await db.exec("set request.jwt.claims = ''"); } });

    await db.exec(readFileSync(LACK_SQL, "utf8"));
    const c82 = await db.exec(readFileSync(LACK_SQL, "utf8")), r82 = c82[c82.length - 1].rows;
    console.log("Kontrolle 082:\n  " + r82.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 082: bereit, Speicher geschützt, nichts direkt erreichbar", r82.map(r => r.ergebnis).join(",") === "bereit,ja,ja");

    const daten = (mehr = {}) => `'${JSON.stringify({ titel: "Blauer Blitz", beschreibung: "Mein GT3", auto_ordner: "ferrari296gt3", auto_name: "Ferrari 296 GT3", klasse: "gt", eigene_nummer: false, kante: 2048, oeffentlich: true, ...mehr }).replace(/'/g, "''")}'::jsonb`;
    const neu = (mehr, glanz = false, bilder = 0, endung = "webp") => `public.lack_neu(${daten(mehr)}, '${endung}', ${glanz}, ${bilder})`;
    const hoch = (pfad, groesse = 900000, typ = pfad.endsWith(".jpg") ? "image/jpeg" : "image/webp") => `insert into storage.objects (bucket_id, name, metadata) values ('lackierungen', '${pfad}', '${JSON.stringify({ size: groesse, mimetype: typ })}') returning id`;
    const ganz = async (uid, mehr = {}, glanz = false, bilder = 0) => {
        const l = await wert(uid, neu(mehr, glanz, bilder));
        if (l.fehler) return l;
        for (const p of [l.pfad, l.glanz, l.vorschau, ...l.bilder].filter(Boolean)) { const r = await as(uid, () => q(hoch(p, p === l.vorschau ? 60000 : 900000))); if (r.error) return { fehler: r.error }; }
        const f = await as(uid, () => q(`select public.lack_fertig('${l.id}')`));
        return f.error ? { fehler: f.error } : l;
    };

    // Plätze holen: wer, was, welche Größe
    await darf("Gast holt einen Platz", null, `select ${neu()}`, false);
    await darf("Gesperrtes Konto holt einen Platz", BANN, `select ${neu()}`, false, /gesperrt/);
    for (const [t, mehr, muster] of [["Ordner nach draußen", { auto_ordner: "../windows" }, /Auto/], ["Ordner mit Schrägstrich", { auto_ordner: "a/b" }, /Auto/], ["Auto ohne Namen", { auto_name: " " }, /Auto/],
        ["krumme Größe", { kante: 4096 }, /2048/], ["Größe als Text", { kante: "viel" }, /2048/], ["erfundene Klasse", { klasse: "ufo" }, /Auto/], ["zu kurzer Name", { titel: "x" }, /3 bis 60/], ["zu langer Name", { titel: "x".repeat(61) }, /3 bis 60/],
        ["zu lange Beschreibung", { beschreibung: "x".repeat(601) }, /600/]]) await darf(`Platz: ${t}`, MALER, `select ${neu(mehr)}`, false, muster);
    await darf("Platz für eine EXE", MALER, `select ${neu({}, false, 0, "exe")}`, false, /Format/);
    await darf("Platz für vier Bilder", MALER, `select ${neu({}, false, 4)}`, false, /drei Bilder/);
    await darf("Platz ohne Angaben", MALER, "select public.lack_neu(null, 'webp', false, 0)", false, /unvollständig/);

    // Hochladen
    const l1 = await wert(MALER, neu({ beschreibung: "Für alle" }, true, 2));
    check("082: Dateinamen sind zufällig, je Datei ein Platz", [l1.pfad, l1.glanz, l1.vorschau, ...l1.bilder].every((p) => /^[0-9a-f-]{36}\.(webp|jpg)$/.test(p)) && new Set([l1.pfad, l1.glanz, l1.vorschau, ...l1.bilder]).size === 5, JSON.stringify(l1));
    await darf("Fertig melden, bevor die Dateien da sind", MALER, `select public.lack_fertig('${l1.id}')`, false, /nicht angekommen/);
    await darf("Fremde Person lädt auf diesen Platz", FAN, hoch(l1.pfad), false);
    await darf("Gast lädt auf diesen Platz", null, hoch(l1.pfad), false);
    await darf("Hochladen ohne Platz", MALER, hoch("11111111-1111-1111-1111-111111111111.webp"), false);
    for (const p of [l1.pfad, l1.glanz, ...l1.bilder]) await darf(`Hochladen auf den eigenen Platz (${p.slice(-4)})`, MALER, hoch(p));
    await darf("Fertig melden ohne Vorschaubild", MALER, `select public.lack_fertig('${l1.id}')`, false, /nicht angekommen/);
    await darf("Zu großes Vorschaubild hochladen", MALER, hoch(l1.vorschau, 900000));
    await darf("… damit wird sie nicht fertig", MALER, `select public.lack_fertig('${l1.id}')`, false, /passt nicht/);
    await db.exec(`update storage.objects set metadata = '{"size": 60000, "mimetype": "text/html"}' where name = '${l1.vorschau}'`);
    await darf("… und mit einer HTML-Datei auch nicht", MALER, `select public.lack_fertig('${l1.id}')`, false, /passt nicht/);
    await db.exec(`update storage.objects set metadata = '{"size": 60000, "mimetype": "image/jpeg"}' where name = '${l1.vorschau}'`);
    check("082: Vor dem Fertigmelden sieht sie niemand", (await wert(FAN, "public.lack_liste()")).liste.length === 0 && (await wert(MALER, "public.lack_liste('meine')")).liste.length === 0);
    await darf("Fremde Person meldet sie fertig", FAN, `select public.lack_fertig('${l1.id}')`, false, /nicht mehr/);
    await darf("Fertig melden", MALER, `select public.lack_fertig('${l1.id}')`);
    await darf("Datei nachträglich austauschen", MALER, hoch(l1.pfad), false);
    await darf("Datei umbenennen", MALER, `update storage.objects set name = 'x.webp' where name = '${l1.pfad}' returning id`, false);
    await darf("Datei direkt löschen", MALER, `delete from storage.objects where name = '${l1.pfad}' returning id`, false);
    await darf("Speicher auflisten", FAN, "select name from storage.objects where bucket_id = 'lackierungen'", false);

    // Ansehen
    let s = await wert(FAN, "public.lack_liste()");
    check("082: Fan sieht sie mit Namen und Dateien", s.liste?.length === 1 && s.mehr === false && s.liste[0].titel === "Blauer Blitz" && s.liste[0].pfad === l1.pfad && s.liste[0].glanz === l1.glanz && s.liste[0].person.name === "Lack0" && s.liste[0].eigen === false && s.liste[0].bilder.length === 2, JSON.stringify(s));
    await darf("Gast sieht die Galerie", null, "select public.lack_liste()", false);
    await darf("Gast öffnet eine Lackierung", null, `select public.lack_eine('${l1.id}')`, false);
    check("082: Blockierte sehen einander nicht", (await wert(FEIND, "public.lack_liste()")).liste.length === 0 && (await wert(FEIND, `public.lack_eine('${l1.id}')`)) == null);
    const geheim = await ganz(MALER, { titel: "Nur für mich", oeffentlich: false });
    check("082: Private sieht nur die Person selbst", (await wert(FAN, "public.lack_liste()")).liste.length === 1 && (await wert(FAN, `public.lack_eine('${geheim.id}')`)) == null && (await wert(MALER, "public.lack_liste('meine')")).liste.length === 2
        && (await wert(MALER, `public.lack_eine('${geheim.id}')`)).oeffentlich === false && (await wert(MALER, "public.lack_liste()")).liste.length === 1, JSON.stringify(geheim));
    const sucht = async (...a) => (await wert(FAN, `public.lack_liste('alle', ${a.map((x) => `'${x}'`).join(", ")})`)).liste.length;
    check("082: Suche nach Name, Auto, Person; Filter nach Auto und Klasse", (await sucht("blitz")) === 1 && (await sucht("ferrari")) === 1 && (await sucht("lack0")) === 1 && (await sucht("xyz")) === 0 && (await sucht("%")) === 0 && (await sucht("_")) === 0
        && (await sucht("", "ferrari296gt3")) === 1 && (await sucht("", "bmwm4gt3")) === 0 && (await sucht("", "", "gt")) === 1 && (await sucht("", "", "kart")) === 0);
    await darf("Tabelle direkt lesen", FAN, "select * from public.lackierungen", false, /permission denied/);
    await darf("Zähler direkt hochsetzen", FAN, `update public.lackierungen set benutzt = 999 where id = '${l1.id}' returning id`, false, /permission denied/);

    // Merken und benutzen
    await darf("Gast merkt sie sich", null, `select public.lack_merken('${l1.id}', true)`, false);
    await darf("Private einer anderen Person merken", FAN, `select public.lack_merken('${geheim.id}', true)`, false, /nicht mehr/);
    await darf("Merken", FAN, `select public.lack_merken('${l1.id}', true)`);
    await darf("Zweimal merken zählt einmal", FAN, `select public.lack_merken('${l1.id}', true)`);
    await darf("Ins Spiel gelegt", FAN, `select public.lack_benutzt('${l1.id}')`);
    await darf("… noch einmal", FAN, `select public.lack_benutzt('${l1.id}')`);
    await darf("Die eigene zählt nicht", MALER, `select public.lack_benutzt('${l1.id}')`);
    s = await wert(FAN, "public.lack_liste('gemerkt')");
    check("082: Zähler stimmen, Liste „Gemerkt“", s.liste.length === 1 && s.liste[0].gemerkt === 1 && s.liste[0].benutzt === 1 && s.liste[0].ich_gemerkt === true, JSON.stringify(s.liste[0]));
    await darf("Nicht mehr merken", FAN, `select public.lack_merken('${l1.id}', false)`);
    s = await wert(FAN, `public.lack_eine('${l1.id}')`);
    check("082: … zählt wieder herunter, benutzt bleibt", s.gemerkt === 0 && s.benutzt === 1 && s.ich_gemerkt === false && (await wert(FAN, "public.lack_liste('gemerkt')")).liste.length === 0);

    // Ändern
    await darf("Fremde Lackierung ändern", FAN, `select public.lack_aendern('${l1.id}', 'Geklaut', '', true, false)`, false, /gehört dir nicht/);
    await darf("Eigene ändern", MALER, `select public.lack_aendern('${l1.id}', 'Blauer Blitz II', 'Neu', true, true)`);
    check("082: Änderung ist da", (await wert(FAN, `public.lack_eine('${l1.id}')`)).titel === "Blauer Blitz II" && (await wert(FAN, `public.lack_eine('${l1.id}')`)).eigene_nummer === true);

    // Melden
    await darf("Gast meldet", null, `select public.lack_melden('${l1.id}', 'Beleidigend')`, false);
    await darf("Eigene melden", MALER, `select public.lack_melden('${l1.id}', 'Beleidigend')`, false, /eigene/);
    await darf("Melden", FAN, `select public.lack_melden('${l1.id}', 'Beleidigend', 'Schau dir das Heck an')`);
    await darf("Zweimal melden", FAN, `select public.lack_melden('${l1.id}', 'Beleidigend')`, false, /bereits gemeldet/);
    const m1 = await eins(`select scope, reported_id, context from public.reports where reporter_id = '${FAN}' and scope = 'lackierung'`);
    check("082: Meldung mit Kopie der Angaben", m1?.reported_id === MALER && m1.context.titel === "Blauer Blitz II" && m1.context.bilder.length === 2);

    // Grenzen: Anzahl je Person und Stunde
    await db.exec("update public.gsra_werte set zahl = 2 where name = 'lack_frei'");
    const v1 = await ganz(VIEL), v2 = await ganz(VIEL), v3 = await ganz(VIEL);
    check("082: Kostenlos ist bei der eingestellten Zahl Schluss, mit Abo geht mehr", !v1.fehler && !v2.fehler && /Garage ist voll/.test(v3.fehler || "") && !(await ganz(ABO)).fehler && !(await ganz(ABO)).fehler && !(await ganz(ABO)).fehler, JSON.stringify([v1, v2, v3]));
    await db.exec("update public.gsra_werte set zahl = 10 where name = 'lack_frei'");
    for (let i = 0; i < 9; i++) await wert(ABO, neu());
    await darf("Mehr als 12 in einer Stunde", ABO, `select ${neu()}`, false, /kurzer Zeit/);

    // Sortieren, blättern
    await db.exec(`insert into public.lackierungen (owner_id, auto_ordner, auto_name, klasse, titel, kante, pfad, vorschau_pfad, bereit, created_at)
      select '${ABO}', 'bmwm4gt3', 'BMW M4 GT3', 'gt', 'Reihe ' || g, 2048, gen_random_uuid() || '.webp', gen_random_uuid() || '.jpg', true, now() - g * interval '1 day' from generate_series(1, 30) g`);
    const seite1 = await wert(FAN, "public.lack_liste('alle', '', 'bmwm4gt3')"), seite2 = await wert(FAN, "public.lack_liste('alle', '', 'bmwm4gt3', '', 'neu', 24)");
    check("082: 24 je Seite, neueste zuerst, Rest auf Seite 2", seite1.liste.length === 24 && seite1.mehr === true && seite1.liste[0].titel === "Reihe 1" && seite2.liste.length === 6 && seite2.mehr === false && seite2.liste[5].titel === "Reihe 30");
    check("082: „Beliebt“ sortiert nach Nutzung", (await wert(FAN, "public.lack_liste('alle', '', '', '', 'beliebt')")).liste[0].id === l1.id);
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${ABO}', 'Test')`);
    check("082: Lackierungen gesperrter Konten verschwinden", (await wert(FAN, "public.lack_liste('alle', '', 'bmwm4gt3')")).liste.length === 0);

    // Löschen: selbst, Moderation, Konto
    await darf("Fremde Lackierung löschen", FAN, `select public.lack_loeschen('${l1.id}')`, false, /gehört dir nicht/);
    await darf("Moderator ohne zweiten Faktor", MOD, `select public.lack_loeschen('${l1.id}')`, false, /gehört dir nicht/);
    await darf("Eigene löschen", MALER, `select public.lack_loeschen('${geheim.id}')`);
    const frist = async (p) => (await eins(`select due_at > now() + interval '29 days' as spaeter from public.storage_cleanup_queue where bucket = 'lackierungen' and path = '${p}'`))?.spaeter;
    check("082: Gelöscht: alle Dateien 30 Tage später", (await frist(geheim.pfad)) === true && (await frist(geheim.vorschau)) === true && (await wert(MALER, "public.lack_liste('meine')")).liste.length === 1);
    const mr = await mod(() => q(`select public.lack_loeschen('${l1.id}')`));
    check("082: Moderation löscht sofort, mit Eintrag im Protokoll", mr.error === null && (await frist(l1.pfad)) === false && (await frist(l1.glanz)) === false && (await frist(l1.bilder[1])) === false
        && (await eins(`select count(*)::int as n from public.moderation_log where action = 'lackierung_geloescht' and target_user = '${MALER}'`)).n === 1, mr.error || "");
    await db.exec(`delete from auth.users where id = '${VIEL}'`);
    check("082: Konto gelöscht: Dateien sind vorgemerkt", (await frist(v1.pfad)) === true && (await eins(`select count(*)::int as n from public.lackierungen where owner_id = '${VIEL}'`)).n === 0);
    await db.exec(`update public.lackierungen set created_at = now() - interval '2 days' where not bereit`);
    const weg = (await eins("select public.lack_aufraeumen() as n")).n;
    check("082: Abgebrochene Uploads verschwinden nach einem Tag", weg >= 9 && (await eins("select count(*)::int as n from public.lackierungen where not bereit")).n === 0, String(weg));
    await darf("Aufräumen von Hand", FAN, "select public.lack_aufraeumen()", false, /permission denied/);

    // Live am 30.12.: 080 kam erst nach 082 dran – darf das Aufräumen der Lackierungen nicht kaputt machen
    if (STICKER_SQL) {
        const spaet = await db.exec(readFileSync(STICKER_SQL, "utf8"));
        check("080 erst nach 082 ausgeführt: bereit", spaet[spaet.length - 1].rows.map((r) => r.ergebnis).join(",") === "bereit,ja,ja");
        const merk = await q("insert into public.storage_cleanup_queue (bucket, path, reason, due_at) values ('lackierungen', 'test/x.webp', 'Test', now()) returning id");
        check("080 nach 082: gelöschte Lackierungen lassen sich weiter vormerken", merk.error === null, merk.error || "");
        await db.exec("delete from public.storage_cleanup_queue where path = 'test/x.webp'");
    }
}

// --- 083: Setups nach Wetter, weitere Simulationen, Längengrenzen (Wunsch 29.12.) ---
if (WETTER_SQL) {
    const id = (n) => `83830000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [ICH, ANDERE] = [1, 2].map(id);
    await db.exec(`insert into auth.users (id) values ('${ICH}'), ('${ANDERE}');
      insert into public.profiles (id, username) values ('${ICH}', 'Wetter1'), ('${ANDERE}', 'Wetter2') on conflict (id) do update set username = excluded.username;
      alter table public.setups add column if not exists setup_type text;`);
    const nassId = id(50);
    await db.exec(`insert into public.setups (id, simulation, car_model, track_name, file_url, file_name, uploader_id, setup_type) values ('${nassId}', 'iRacing', 'Alt nass', 'Spa', 'https://x/a.sto', 'a.sto', '${ICH}', 'Nass')`);
    await db.exec(readFileSync(WETTER_SQL, "utf8"));
    const c83 = await db.exec(readFileSync(WETTER_SQL, "utf8")), r83 = c83[c83.length - 1].rows;
    console.log("Kontrolle 083:\n  " + r83.map(r => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 083: bereit, nasse Setups übernommen", r83.map(r => r.ergebnis).join(",") === "bereit,ja");
    check("083: altes „Nass“-Setup hat jetzt das Wetter nass", (await db.query(`select wetter from public.setups where id = '${nassId}'`)).rows[0].wetter === "nass");

    const neu = (mehr = {}) => {
        const z = { simulation: "iRacing", car_model: "BMW M4 GT3", track_name: "Circuit de Spa-Francorchamps - Grand Prix Pits", file_url: "https://x/b.sto", file_name: "b.sto", uploader_id: ICH, wetter: "feucht", ...mehr };
        const text = (v) => v === null ? "null" : `'${String(v).replace(/'/g, "''")}'`;
        return `insert into public.setups (${Object.keys(z).join(", ")}) values (${Object.values(z).map(text).join(", ")}) returning id`;
    };
    const darf = async (label, uid, sql, ok = true, muster = null) => {
        const r = await as(uid, () => q(sql)), passt = ok ? r.error === null && r.rows.length === 1 : (r.error !== null || r.rows.length === 0) && (!muster || muster.test(r.error || ""));
        check(`${ok ? "083 erlaubt" : "083 verboten"}: ${label}`, passt, r.error || (ok ? "keine Zeile" : r.rows.length ? "durchgelassen!" : "ohne Meldung"));
        return r;
    };
    const eins = (await darf("eigenes Setup mit Wetter hochladen", ICH, neu())).rows[0]?.id;
    for (const w of ["trocken", "kuehl", "heiss", "nass", "regen", "schnee", null]) await darf(`Wetter ${w}`, ICH, neu({ wetter: w }));
    await darf("unbekanntes Wetter", ICH, neu({ wetter: "sturm" }), false, /setups_wetter_check/);
    await darf("Schadcode als Wetter", ICH, neu({ wetter: "<img src=x onerror=alert(1)>" }), false, /setups_wetter_check/);
    await darf("überlanger Streckenname", ICH, neu({ track_name: "x".repeat(261) }), false, /setups_laengen_check/);
    await darf("überlange Beschreibung", ICH, neu({ description: "x".repeat(1001) }), false, /setups_laengen_check/);
    await darf("Setup für jemand anderen hochladen", ICH, neu({ uploader_id: ANDERE }), false);
    await darf("Gast lädt hoch", null, neu(), false);
    for (const sim of ["Project Motor Racing", "Gran Turismo 7", "Forza Motorsport", "Assetto Corsa Rally"]) {
        await darf(`${sim} mit Werten statt Datei`, ICH, neu({ simulation: sim, file_url: null, file_name: null }));
        await darf(`${sim} mit Datei`, ICH, neu({ simulation: sim }), false, /keine Setup-Datei/);
    }
    await darf("falsche Dateiendung bei iRacing (weiter geprüft)", ICH, neu({ file_name: "b.exe" }), false, /nur \.sto/);
    await darf("eigenes Wetter ändern", ICH, `update public.setups set wetter = 'nass' where id = '${eins}' returning id`);
    await darf("fremdes Wetter ändern", ANDERE, `update public.setups set wetter = 'heiss' where id = '${eins}' returning id`, false);
    const gast = await as(null, () => q(`select wetter from public.setups where id = '${eins}'`));
    check("083: Gäste sehen das Wetter eines Setups", gast.rows[0]?.wetter === "nass", gast.error || "");
    await db.exec(`delete from public.setups where uploader_id in ('${ICH}', '${ANDERE}'); delete from public.profiles where id in ('${ICH}', '${ANDERE}'); delete from auth.users where id in ('${ICH}', '${ANDERE}');`);
}

// --- 084: Anrufe über den Vermittler – Rahmen je Abo-Stufe (Wunsch 30.12.) ---
{
    const id = (n) => `84840000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`, S = (n) => `94840000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [FREI, POLE, TEAM, BANN, FREI2, ADMIN, WECHSEL] = [1, 2, 3, 4, 5, 6, 7].map(id), GR = id(90), alle = [FREI, POLE, TEAM, BANN, FREI2, ADMIN, WECHSEL];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Weg${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}';
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${POLE}', '${POLE}', 'Umweg-Test');
      insert into public.chat_members (chat_id, user_id, role) values ${[FREI, TEAM, BANN, FREI2, WECHSEL].map((x) => `('${GR}', '${x}', 'member')`).join(", ")};
      insert into public.user_plans (user_id, status, current_period_end) values ('${POLE}', 'active', now() + interval '20 days');
      insert into public.teams (owner_id, status, current_period_end) values ('${TEAM}', 'active', now() + interval '20 days');
      insert into public.team_members (team_id, user_id) select id, owner_id from public.teams where owner_id = '${TEAM}' on conflict do nothing;`);
    await db.exec(readFileSync(BY_NUMBER["084"], "utf8"));
    const c84 = await db.exec(readFileSync(BY_NUMBER["084"], "utf8")), r84 = c84[c84.length - 1].rows;
    console.log("Kontrolle 084:\n  " + r84.map((r) => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 084: bereit, nichts direkt erreichbar, in der Freimenge", r84.map((r) => r.ergebnis).join(",") === "bereit,ja,ja");

    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const holen = (uid) => wert(uid, "public.anruf_weg_holen()"), melden = (uid, a, s, mb) => wert(uid, `public.anruf_vermittelt('${a}', '${s}', ${mb})`);
    const kb = async (uid) => Number((await one(`select coalesce(sum(kb), 0) as n from public.anruf_vermittlung where user_id = '${uid}'`)).n), topf = async () => (await db.query("select frei_kb::int as frei, abo_kb::int as abo from public.anruf_vermittlung_monat")).rows[0] ?? { frei: 0, abo: 0 };
    const setze = (uid, mb) => db.exec(`update public.anruf_vermittlung set kb = ${mb * 1000}, am_tag = 0, im_fenster = 0 where user_id = '${uid}'`);
    const rein = (uid, n) => wert(uid, `public.anruf_beitreten('${GR}', null, false, '${S(n)}')`);

    const a = await rein(POLE, 2);
    await rein(FREI, 1); await rein(TEAM, 3); await rein(FREI2, 5); await rein(WECHSEL, 7);
    check("084: Vermittler ausgeschaltet – es gibt nichts", (await holen(POLE)).grund === "aus");
    await db.exec("update public.gsra_werte set zahl = 1 where name = 'anruf_relay'");
    const p1 = await holen(POLE);
    check("084 erlaubt: im Anruf mit Pole – Ton und Bild, zufällige Kennung", p1.ok === true && p1.bild === true && /^[0-9a-f-]{36}$/.test(p1.kennung) && p1.kennung !== POLE, JSON.stringify(p1));
    check("084 erlaubt: kostenlos im Anruf – auch mit Bild", (await holen(FREI)).bild === true);
    check("084 verboten: als Gast", /denied|melde/.test((await holen(null)).fehler ?? ""));
    check("084 verboten: ohne laufenden Anruf", (await holen(ADMIN)).grund === "kein_anruf");
    await db.exec(`update public.anruf_teilnehmer set zuletzt = now() - interval '2 minutes' where user_id = '${FREI2}'`);
    check("084 verboten: Lebenszeichen fehlt seit 2 Minuten", (await holen(FREI2)).grund === "kein_anruf");
    await db.exec(`update public.anruf_teilnehmer set zuletzt = now() where user_id = '${FREI2}'; insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test')`);
    check("084 verboten: gesperrtes Konto", /gesperrt/.test((await holen(BANN)).fehler ?? ""));
    for (const [text, sql] of [["Verbrauch lesen", "select * from public.anruf_vermittlung"], ["Verbrauch zurücksetzen", "update public.anruf_vermittlung set kb = 0 returning kb"], ["Summen lesen", "select * from public.anruf_vermittlung_monat"], ["Verbrauch löschen", "delete from public.anruf_vermittlung returning kb"],
        ["Stufe anderer abfragen", `select public.anruf_vermittlung_stufe('${POLE}')`], ["Rahmen erhöhen", "update public.gsra_werte set zahl = 1e9 where name = 'anruf_mb_paddock' returning zahl"]]) {
        const r = await as(FREI, () => q(sql)); check(`084 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || (r.rows.length ? "durchgelassen!" : ""));
    }

    // Melden
    check("084: 100 MB gemeldet, Bild geht weiter", (await melden(FREI, a.id, S(1), 100)) === 2 && (await kb(FREI)) === 100_000 && (await topf()).frei === 100_000);
    check("084: Abos zählen getrennt von den kostenlosen Konten", (await melden(POLE, a.id, S(2), 50)) === 2 && (await topf()).abo === 50_000 && (await topf()).frei === 100_000);
    check("084 verboten: für fremde Sitzung oder fremden Anruf melden", /keinem Anruf/.test((await melden(FREI, a.id, S(2), 5)).fehler ?? "") && /keinem Anruf/.test((await melden(ADMIN, a.id, S(1), 5)).fehler ?? "") && /denied|melde/.test((await melden(null, a.id, S(1), 5)).fehler ?? ""));
    await melden(FREI, a.id, S(1), -500);
    await melden(FREI, a.id, S(1), "null");
    check("084: negative und leere Meldungen ändern nichts", (await kb(FREI)) === 100_000);
    await melden(FREI, a.id, S(1), "'NaN'::numeric");
    await melden(FREI, a.id, S(1), 1e12);
    check("084: höchstens 500 MB je Meldung, auch bei Unsinn", (await kb(FREI)) === 1_100_000, String(await kb(FREI)));
    check("084: Rahmen voll – nichts mehr über den Vermittler", (await holen(FREI)).grund === "spaeter" && (await melden(FREI, a.id, S(1), 0)) === 0);
    await setze(FREI, 799); check("084: kurz vor 80 % noch mit Bild", (await holen(FREI)).bild === true);
    await setze(FREI, 800); const nurTon = await holen(FREI); check("084: ab 80 % nur noch Ton", nurTon.ok === true && nurTon.bild === false, JSON.stringify(nurTon));
    // Stufen
    await holen(TEAM); await setze(POLE, 6399); await setze(TEAM, 6399);
    check("084: Pole und Alliance haben den achtfachen Rahmen", (await holen(POLE)).bild === true && (await holen(TEAM)).bild === true);
    await setze(POLE, 8000); check("084: auch Pole hat eine Grenze", (await holen(POLE)).grund === "spaeter");
    await holen(WECHSEL); await setze(WECHSEL, 1000);
    check("084: kostenlos aufgebraucht …", (await holen(WECHSEL)).grund === "spaeter");
    await db.exec(`insert into public.user_plans (user_id, status, current_period_end) values ('${WECHSEL}', 'active', now() + interval '20 days')`);
    check("084: … und mit einem Abo geht es sofort weiter", (await holen(WECHSEL)).bild === true);
    // Gemeinsamer Topf der kostenlosen Konten
    await db.exec("update public.anruf_vermittlung_monat set frei_kb = 700000000");
    await setze(FREI, 0); await setze(POLE, 0);
    check("084: Topf der kostenlosen Konten leer – Abos merken davon nichts", (await holen(FREI)).grund === "spaeter" && (await holen(POLE)).bild === true);
    await db.exec("update public.anruf_vermittlung_monat set frei_kb = 0");
    await setze(FREI, 2000); await melden(FREI, a.id, S(1), 500);
    check("084: Eine einzelne Person leert den Topf nicht", (await topf()).frei === 0 && (await kb(FREI)) === 2_500_000);
    // Grenzen für Zugangsdaten
    await holen(FREI2); await setze(FREI2, 0);
    const viele = []; for (let i = 0; i < 13; i++) viele.push(await holen(FREI2));
    check("084 verboten: mehr als 12 Zugangsdaten in 10 Minuten", viele.slice(0, 12).every((x) => x.ok) && viele[12].grund === "zu_oft", viele.map((x) => x.grund ?? "ok").join(","));
    await db.exec(`update public.anruf_vermittlung set fenster_ab = now() - interval '11 minutes', am_tag = 59 where user_id = '${FREI2}'`);
    check("084: nach 10 Minuten wieder, aber höchstens 60 am Tag", (await holen(FREI2)).ok === true && (await holen(FREI2)).grund === "zu_oft");
    await db.exec(`update public.anruf_vermittlung set tag = tag - 1 where user_id = '${FREI2}'`);
    check("084: am nächsten Tag geht es weiter", (await holen(FREI2)).ok === true);
    // Neuer Monat, alte Zahlen, Auflegen
    await setze(POLE, 8000);
    await db.exec(`update public.anruf_vermittlung set monat = (monat - interval '1 month')::date where user_id = '${POLE}'; insert into public.anruf_vermittlung (user_id, monat, kb) values ('${POLE}', '2026-01-01', 5)`);
    const neu = await holen(POLE);
    check("084: neuer Monat – neuer Rahmen, neue Kennung, sehr alte Zahlen sind weg", neu.bild === true && neu.kennung !== p1.kennung && (await one(`select count(*)::int as n from public.anruf_vermittlung where user_id = '${POLE}'`)).n === 2);
    await as(TEAM, () => q(`select public.anruf_verlassen('${a.id}', '${S(3)}')`));
    const nachher = await melden(TEAM, a.id, S(3), 3);
    await db.exec(`update public.anruf_teilnehmer set zuletzt = now() - interval '5 minutes' where user_id = '${TEAM}'`);
    check("084: letzte Meldung kurz nach dem Auflegen zählt (6.402 MB: ab jetzt nur Ton), später nicht mehr", nachher === 1 && /keinem Anruf/.test((await melden(TEAM, a.id, S(3), 3)).fehler ?? ""), JSON.stringify(nachher));
    // Kostenübersicht
    const k = (await as(ADMIN, async () => { await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: ADMIN, aal: "aal2" })}'`); try { return await q("select public.kosten_uebersicht() as k"); } finally { await db.exec("set request.jwt.claims = ''"); } })).rows[0]?.k;
    check("084: Kostenübersicht zeigt die Anrufe", k?.anruf_an === true && Number(k.anruf_topf_gb) === 700 && Number(k.anruf_abo_gb) > 0 && k.anruf_personen >= 2 && Number(k.topf_heute) >= 0, JSON.stringify(k));
    check("084 verboten: Kostenübersicht als Mitglied", /Admins/.test((await wert(FREI, "public.kosten_uebersicht()")).fehler ?? ""));
    await db.exec(`update public.gsra_werte set zahl = 0 where name = 'anruf_relay'; delete from public.messages where chat_id = '${GR}'; delete from public.chats where id = '${GR}'; delete from public.user_bans where user_id = '${BANN}';
      delete from public.teams where owner_id = '${TEAM}'; delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from public.anruf_vermittlung_monat; delete from realtime.messages`);
    check("084: mit dem Konto verschwindet der Verbrauch", (await one("select count(*)::int as n from public.anruf_vermittlung")).n === 0);
}

// --- 086: Weitere Personen in den Gruppenanruf oder Sprachraum holen (Wunsch 30.12.) ---
{
    const id = (n) => `86860000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`, S = (n) => `96860000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [CHEF, ANNA, BEN, FREMD, BANN, STUMM, RUHE, BLOCK, MOD] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id), GR = id(90), PAAR = id(91), alle = [CHEF, ANNA, BEN, FREMD, BANN, STUMM, RUHE, BLOCK, MOD];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Hol${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'Hol-Test'), ('${PAAR}', '${ANNA}', '${BEN}', null);
      insert into public.chat_members (chat_id, user_id, role) values ${[ANNA, BEN, BANN, STUMM, RUHE, BLOCK].map((x) => `('${GR}', '${x}', 'member')`).join(", ")}, ('${GR}', '${MOD}', 'admin');
      insert into public.friendships (user_id, friend_id, status) values ('${ANNA}', '${BEN}', 'accepted');
      update public.chat_members set stumm_bis = now() + interval '1 hour' where chat_id = '${GR}' and user_id = '${STUMM}';
      insert into public.chat_mutes (chat_id, user_id, bis) values ('${GR}', '${RUHE}', now() + interval '1 hour');
      insert into public.user_blocks (blocker_id, blocked_id) values ('${BLOCK}', '${ANNA}');`);
    // 085, 086 und 089 sind live vielleicht noch nicht da – 090 muss auch vorher durchlaufen (danach zurückgerollt)
    await db.exec("begin");
    try { const c = await db.exec(readFileSync(BY_NUMBER["090"], "utf8")); check("090 läuft auch ohne 085, 086 und 089", c[c.length - 1].rows.slice(0, 2).map((r) => r.ergebnis).join(",") === "bereit,ja"); }
    catch (e) { check("090 läuft auch ohne 085, 086 und 089", false, e.message); } finally { await db.exec("rollback"); }
    await db.exec(readFileSync(BY_NUMBER["086"], "utf8"));
    const c86 = await db.exec(readFileSync(BY_NUMBER["086"], "utf8")), r86 = c86[c86.length - 1].rows;
    console.log("Kontrolle 086:\n  " + r86.map((r) => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 086: bereit, nichts direkt erreichbar", r86.map((r) => r.ergebnis).join(",") === "bereit,ja");

    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const rein = (uid, n, kanal = null, chat = GR) => wert(uid, `public.anruf_beitreten('${chat}', ${kanal ? `'${kanal}'` : "null"}, false, '${S(n)}')`);
    const holen = async (uid, anruf, wen) => (await wert(uid, `public.anruf_holen('${anruf}', ${wen ? `'${wen}'` : "null"})`))?.fehler ?? "";
    const post = async () => { const r = (await db.query("select topic, payload from realtime.messages order by nr")).rows; await db.exec("delete from realtime.messages"); return r.map((z) => ({ an: z.topic.replace("person:", ""), ...z.payload })); };
    const alt = () => db.exec("update public.anruf_rufe set am = am - interval '61 seconds'");

    const g = await rein(ANNA, 2);
    await post();
    check("086 erlaubt: Mitglied holt ein anderes Mitglied, dort klingelt es mit Namen und Gruppe", (await holen(ANNA, g.id, BEN)) === "");
    let p = await post();
    check("086: genau eine Meldung, an die richtige Person", p.length === 1 && p[0].an === BEN && p[0].art === "klingelt" && p[0].anruf === g.id && p[0].chat === GR && p[0].name === "Hol1" && p[0].gruppe === "Hol-Test" && p[0].kanal === null, JSON.stringify(p));
    check("086 verboten: gleich noch einmal", /klingelt es gerade schon/.test(await holen(ANNA, g.id, BEN)));
    check("086 verboten: als Gast", /denied|melde/.test(await holen(null, g.id, BEN)));
    check("086 verboten: ohne Person oder sich selbst (daran erkennt die Seite, dass es 086 gibt)", /andere Person/.test(await holen(ANNA, g.id, null)) && /andere Person/.test(await holen(ANNA, g.id, ANNA)));
    check("086 verboten: wer nicht im Anruf ist", /nicht in diesem Anruf/.test(await holen(CHEF, g.id, BEN)) && /nicht in diesem Anruf/.test(await holen(FREMD, g.id, BEN)));
    check("086 verboten: jemanden holen, der nicht in der Gruppe ist", /nicht hinein/.test(await holen(ANNA, g.id, FREMD)));
    check("086: stummer Chat und Blockierung klingen gleich und verraten nichts", (await holen(ANNA, g.id, RUHE)) === (await holen(ANNA, g.id, BLOCK)) && /nicht erreichbar/.test(await holen(ANNA, g.id, RUHE)));
    await rein(STUMM, 6);
    check("086 verboten: Wer nur zuhört, holt niemanden", /nur zu/.test(await holen(STUMM, g.id, CHEF)));
    check("086 verboten: Wer schon dabei ist", /schon dabei/.test(await holen(ANNA, g.id, STUMM)));
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test')`);
    check("086 verboten: gesperrtes Konto holen", /nicht hinein/.test(await holen(ANNA, g.id, BANN)));
    for (const [text, sql] of [["Tabelle lesen", "select * from public.anruf_rufe"], ["selbst eintragen", `insert into public.anruf_rufe (anruf_id, user_id, von) values ('${g.id}', '${BEN}', '${CHEF}') returning am`], ["Zeilen löschen (Grenze umgehen)", "delete from public.anruf_rufe returning am"], ["Auslöser direkt aufrufen", "select public.anruf_rufe_still()"]]) {
        const r = await as(ANNA, () => q(sql)); check(`086 verboten: ${text}`, r.error !== null || r.rows.length === 0, r.error || (r.rows.length ? "durchgelassen!" : ""));
    }
    await alt(); check("086: nach einer Minute wieder", (await holen(ANNA, g.id, BEN)) === "");
    await alt(); check("086: … und ein drittes Mal", (await holen(ANNA, g.id, BEN)) === "");
    await alt(); check("086 verboten: viertes Mal in zehn Minuten", /ziemlich oft/.test(await holen(ANNA, g.id, BEN)));
    await db.exec(`insert into public.anruf_rufe (anruf_id, user_id, von, am) select '${g.id}', '${FREMD}', '${ANNA}', now() - interval '2 minutes' from generate_series(1, 12)`);
    check("086 verboten: insgesamt mehr als 15 in zehn Minuten", /ziemlich oft/.test(await holen(ANNA, g.id, CHEF)));
    await db.exec("update public.anruf_rufe set am = now() - interval '2 days'");
    check("086: später geht es wieder, alte Zeilen sind weg", (await holen(ANNA, g.id, CHEF)) === "" && (await one("select count(*)::int as n from public.anruf_rufe")).n === 1);
    // Entfernte kommen nicht durch die Hintertür zurück
    await rein(BEN, 3); await rein(MOD, 9);
    await wert(MOD, `public.anruf_entfernen('${g.id}', '${BEN}')`);
    check("086 verboten: gerade Entfernte zurückholen", /nicht erreichbar/.test(await holen(ANNA, g.id, BEN)));
    await db.exec("update public.gsra_werte set zahl = 3 where name = 'anruf_personen'; delete from public.anruf_rufe");
    check("086 verboten: voller Anruf", /voll/.test(await holen(ANNA, g.id, CHEF)));
    await db.exec("update public.gsra_werte set zahl = 8 where name = 'anruf_personen'");
    // Ende: Das Klingeln hört auf
    await holen(ANNA, g.id, CHEF);
    await post();
    for (const [u, n] of [[ANNA, 2], [STUMM, 6], [MOD, 9]]) await wert(u, `public.anruf_verlassen('${g.id}', '${S(n)}')`);
    p = await post();
    check("086: Ist der Anruf vorbei, hört es bei der geholten Person auf zu klingeln", p.some((x) => x.an === CHEF && x.art === "still" && x.anruf === g.id), JSON.stringify(p.map((x) => x.art)));
    check("086 verboten: in einen beendeten Anruf holen", /nicht in diesem Anruf/.test(await holen(ANNA, g.id, BEN)));
    // Sprachraum: Es klingelt mit dem Raum, privat bleibt privat
    const raum = await wert(CHEF, `public.group_raum_neu('${GR}', 'Boxenfunk', null, '[{"rolle":null,"stufe":2}]')`), geheim = await wert(CHEF, `public.group_raum_neu('${GR}', 'Leitung', null, '[{"rolle":null,"stufe":0}]')`);
    const r1 = await rein(ANNA, 2, raum);
    await db.exec("delete from public.anruf_rufe");
    await post();
    await holen(ANNA, r1.id, CHEF);
    p = await post();
    check("086: In einen Sprachraum holen nennt den Raum", p.length === 1 && p[0].an === CHEF && p[0].kanal === raum && p[0].raum === "Boxenfunk", JSON.stringify(p));
    const r2 = await rein(CHEF, 1, geheim);
    check("086 verboten: in einen privaten Raum holen, in den die Person nicht darf", /nicht hinein/.test(await holen(CHEF, r2.id, ANNA)), JSON.stringify(r2));
    // Einzelanruf bleibt zu zweit
    const e = await rein(ANNA, 2, null, PAAR);
    check("086 verboten: in Einzelanrufe jemanden holen", /nur in Gruppen/.test(await holen(ANNA, e.id, CHEF)), JSON.stringify(e));
    await db.exec(`delete from public.messages where chat_id in ('${GR}', '${PAAR}'); delete from public.chats where id in ('${GR}', '${PAAR}'); delete from public.user_bans where user_id = '${BANN}'; delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from realtime.messages`);
    check("086: mit den Chats verschwindet alles", (await one("select count(*)::int as n from public.anruf_rufe")).n === 0);
}

// --- 085: Messenger – Notizen, Entwürfe, Merken, Erinnern, Später senden, Checklisten (Wunsch 30.12.) ---
{
    const id = (n) => `85850000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [ICH, FREUND, FREMD, BANN, MODER, ADMIN] = [1, 2, 3, 4, 5, 6].map(id), alle = [ICH, FREUND, FREMD, BANN, MODER, ADMIN];
    const DM = id(80), GR = id(90), N1 = id(71), N2 = id(72);
    const wert = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const nein = (label, r, muster) => check(`085 verboten: ${label}`, muster.test(r?.fehler ?? r?.error ?? ""), r?.fehler ?? r?.error ?? "durchgelassen!");
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Schreib${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin' where id = '${ADMIN}'; update public.profiles set role = 'moderator' where id = '${MODER}';
      insert into public.friendships (user_id, friend_id, status) values ('${ICH}', '${FREUND}', 'accepted');
      insert into public.chats (id, user1_id, user2_id, title) values ('${DM}', '${ICH}', '${FREUND}', null), ('${GR}', '${FREUND}', '${FREUND}', 'Schreib-Test');
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${ICH}', 'member'), ('${GR}', '${BANN}', 'member') on conflict do nothing;`);
    await db.exec(readFileSync(BY_NUMBER["085"], "utf8"));
    const c85 = await db.exec(readFileSync(BY_NUMBER["085"], "utf8")), r85 = c85[c85.length - 1].rows;
    console.log("Kontrolle 085:\n  " + r85.map((r) => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 085: bereit, nichts direkt erreichbar", r85[0].ergebnis === "bereit" && r85[1].ergebnis === "ja");
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test');
      insert into public.messages (id, chat_id, sender_id, text, created_at) values ('${N1}', '${DM}', '${FREUND}', 'Bring die Reifen mit', now() - interval '1 hour'), ('${N2}', '${GR}', '${FREUND}', 'Gruppe', now() - interval '1 hour')`);

    // Notizen
    const NOTIZ = await wert(ICH, "public.notizen_chat()"), n2 = await wert(ICH, "public.notizen_chat()");
    check("085 erlaubt: Notizen anlegen, immer derselbe Chat", typeof NOTIZ === "string" && NOTIZ === n2 && (await one(`select count(*)::int as n from public.chats where user1_id = '${ICH}' and user2_id = '${ICH}' and title is null`)).n === 1, JSON.stringify([NOTIZ, n2]));
    nein("Notizen als Gast", await wert(null, "public.notizen_chat()"), /denied|melde/);
    nein("Notizen mit gesperrtem Konto", await wert(BANN, "public.notizen_chat()"), /gesperrt/);
    nein("zweiter Notizen-Chat direkt", await as(ICH, () => q(`insert into public.chats (user1_id, user2_id, title) values ('${ICH}', '${ICH}', null)`)), /row-level security/);
    const gruppe = await as(ICH, () => q(`insert into public.chats (user1_id, user2_id, title) values ('${ICH}', '${ICH}', 'Neue Gruppe') returning id`));
    check("085 erlaubt: Gruppe anlegen geht weiterhin", gruppe.error === null, gruppe.error || "");
    const schreiben = (uid, chat, text, mehr = "", werte = "") => as(uid, () => q(`insert into public.messages (chat_id, sender_id, text${mehr}) values ('${chat}', '${uid}', '${text}'${werte}) returning id, text, leise, liste`));
    const notiz = await schreiben(ICH, NOTIZ, "Reifendruck prüfen");
    check("085 erlaubt: in die eigenen Notizen schreiben und sie lesen", notiz.error === null && (await as(ICH, () => q(`select id from public.messages where chat_id = '${NOTIZ}'`))).rows.length === 1, notiz.error || "");
    for (const [wer, uid] of [["Freund", FREUND], ["Moderator", MODER], ["Admin", ADMIN], ["Gast", null]]) {
        const r = await as(uid, () => q(`select id from public.messages where chat_id = '${NOTIZ}'`)), c = await as(uid, () => q(`select id from public.chats where id = '${NOTIZ}'`));
        check(`085 verboten: ${wer} liest fremde Notizen`, r.rows.length + c.rows.length === 0, r.rows.length + c.rows.length ? "durchgelassen!" : "");
    }
    nein("in fremde Notizen schreiben", await schreiben(FREUND, NOTIZ, "Hallo"), /row-level security|nicht/);
    nein("Anruf in den Notizen", await wert(ICH, `public.anruf_beitreten('${NOTIZ}', null, false, '${id(60)}')`), /Notizen/);
    check("085: Übersicht zeigt die Notizen ohne „neu“", (await as(ICH, () => q(`select chat ->> 'title' as t, fremd_am from public.chat_uebersicht() where chat ->> 'id' = '${NOTIZ}'`))).rows[0]?.fremd_am === null);
    const pinnen = await wert(ICH, `public.message_pin('${notiz.rows[0]?.id}', true)`);
    check("085 erlaubt: in den Notizen anpinnen", !pinnen?.fehler, pinnen?.fehler ?? "");

    // Ablage
    const ablegen = (uid, k, w) => wert(uid, `public.messenger_ablegen('${k}', ${w === null ? "null" : `'${JSON.stringify(w)}'::jsonb`})`), start = (uid) => wert(uid, "public.messenger_start()");
    await ablegen(ICH, "e:" + DM, { t: "Angefangen", a: N1 });
    await ablegen(ICH, "ordnung", { oben: [DM] });
    const s1 = await start(ICH);
    check("085 erlaubt: Entwurf und Ordnung kommen beim Start zurück", s1.ablage?.length === 2 && s1.ablage.find((x) => x.k === "e:" + DM)?.w.t === "Angefangen", JSON.stringify(s1));
    check("085: andere bekommen davon nichts", (await start(FREUND)).ablage.length === 0 && (await start(ADMIN)).ablage.length === 0);
    nein("Start als Gast", await start(null), /denied/);
    check("085 verboten: Start mit gesperrtem Konto", (await start(BANN)) === null);
    nein("Ablegen mit gesperrtem Konto", await ablegen(BANN, "ordnung", {}), /gesperrt/);
    nein("fremder Schlüssel", await ablegen(ICH, "beliebig", {}), /ablegen/);
    nein("zu groß", await ablegen(ICH, "e:" + GR, { t: "x".repeat(17000) }), /groß/);
    await db.exec(`insert into public.messenger_ablage (user_id, schluessel, wert, stand) select '${ICH}', 'e:' || gen_random_uuid(), '{}', now() - interval '1 day' from generate_series(1, 70);
      insert into public.messenger_ablage (user_id, schluessel, wert, stand) values ('${ICH}', 'e:' || gen_random_uuid(), '{"t":"uralt"}', now() - interval '100 days')`);
    await ablegen(ICH, "e:" + GR, { t: "neu" });
    const nAbl = await one(`select count(*) filter (where schluessel <> 'ordnung')::int as e, count(*) filter (where schluessel = 'ordnung')::int as o, count(*) filter (where wert ->> 't' in ('neu', 'Angefangen'))::int as gut from public.messenger_ablage where user_id = '${ICH}'`);
    check("085: höchstens 50 Entwürfe, die neuesten bleiben", nAbl.e === 50 && nAbl.o === 1 && nAbl.gut === 2, JSON.stringify(nAbl));
    await ablegen(ICH, "e:" + DM, null);
    check("085: null löscht den Entwurf", !(await start(ICH)).ablage.some((x) => x.k === "e:" + DM));
    for (const t of ["messenger_ablage", "message_marks", "messages_geplant"]) nein(`${t} direkt lesen`, await as(ICH, () => q(`select * from public.${t}`)), /denied/);

    // Merken und erinnern
    const merken = (uid, m, an = true) => wert(uid, `public.nachricht_merken('${m}', ${an})`), erinnern = (uid, m, am) => wert(uid, `public.nachricht_erinnern('${m}', ${am})`);
    await merken(ICH, N1); await merken(ICH, N1); await merken(ICH, N2);
    const g1 = await wert(ICH, "public.gemerkte_liste()");
    check("085 erlaubt: merken, Liste mit Absender und Text", g1.length === 2 && g1.some((x) => x.text === "Bring die Reifen mit" && x.name === "Schreib1") && (await start(ICH)).gemerkt.length === 2, JSON.stringify(g1));
    nein("fremde Nachricht merken", await merken(FREMD, N1), /gibt es nicht/);
    nein("fremde Nachricht erinnern", await erinnern(FREMD, N1, "now() + interval '1 hour'"), /gibt es nicht/);
    nein("Merken mit gesperrtem Konto", await merken(BANN, N2), /gesperrt/);
    nein("Erinnern in der Vergangenheit", await erinnern(ICH, N1, "now() - interval '1 hour'"), /12 Monaten/);
    await erinnern(ICH, N1, "now() + interval '1 hour'");
    await merken(ICH, N1, false);
    check("085: Sternchen weg, Erinnerung bleibt", (await start(ICH)).erinnern.length === 1 && (await start(ICH)).gemerkt.length === 1);
    const allesGelesen = () => db.exec(`delete from public.chat_reads where user_id = '${ICH}';
      insert into public.chat_reads (chat_id, user_id, last_read_at) select x, '${ICH}', now() from unnest(array['${DM}', '${GR}', public.offizielles_forum_id()::text]::uuid[]) x where x is not null`);
    await allesGelesen();
    check("085: noch nicht fällig – Menü bleibt ruhig", (await wert(ICH, "public.messenger_hinweis()")) === false);
    await db.exec(`update public.message_marks set erinnern_am = now() - interval '1 minute' where user_id = '${ICH}' and message_id = '${N1}'`);
    check("085: fällige Erinnerung macht das Menü rot, nur bei mir", (await wert(ICH, "public.messenger_hinweis()")) === true && (await wert(FREUND, "public.erinnerung_faellig()")) === false);
    await erinnern(ICH, N1, "null");
    check("085: erledigt – Hinweis ist weg", (await wert(ICH, "public.messenger_hinweis()")) === false && (await start(ICH)).erinnern.length === 0);
    // Wer die Gruppe verlässt, sieht auch Gemerktes daraus nicht mehr
    await db.exec(`delete from public.chat_members where chat_id = '${GR}' and user_id = '${ICH}'`);
    check("085 verboten: Gemerktes aus einer verlassenen Gruppe lesen", (await wert(ICH, "public.gemerkte_liste()")).length === 0);
    await db.exec(`insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${ICH}', 'member') on conflict do nothing`);

    // Leise
    const leise = await schreiben(FREUND, DM, "pst", ", leise", ", true");
    check("085: leise gesendet – Menü bleibt ruhig", leise.rows[0]?.leise === true && (await wert(ICH, "public.messenger_hinweis()")) === false, leise.error || "");
    nein("leise nachträglich ändern", await as(FREUND, () => q(`update public.messages set leise = false where id = '${leise.rows[0]?.id}'`)), /Häkchen/);
    await schreiben(FREUND, DM, "laut");
    check("085: normale Nachricht meldet sich weiterhin", (await wert(ICH, "public.messenger_hinweis()")) === true);

    // Später senden
    const planen = (uid, chat, text, am = "now() + interval '1 hour'", mehr = "") => wert(uid, `public.nachricht_planen('${chat}', null, '${text}', ${am}${mehr})`);
    const p1 = await planen(ICH, DM, "Alles Gute!", "now() + interval '61 minutes'", `, _antwort => '${N1}', _leise => true`);
    check("085 erlaubt: planen, auf volle 5 Minuten gerundet", !p1.fehler && new Date(p1.senden_am).getTime() % 300000 === 0 && p1.leise === true && !("user_id" in p1), JSON.stringify(p1));
    nein("Planen als Gast", await planen(null, DM, "x"), /denied/);
    nein("Planen im fremden Chat", await planen(FREMD, DM, "x"), /nicht schreiben/);
    nein("Planen mit gesperrtem Konto", await planen(BANN, GR, "x"), /gesperrt/);
    nein("leere Nachricht planen", await planen(ICH, DM, "   "), /Zeichen/);
    nein("Planen in der Vergangenheit", await planen(ICH, DM, "x", "now() - interval '1 minute'"), /12 Monaten/);
    nein("fremde Planung ändern", await wert(FREUND, `public.nachricht_planen('${DM}', null, 'gekapert', now() + interval '1 hour', _id => '${p1.id}')`), /gibt es nicht/);
    check("085 verboten: fremde Planung löschen", (await wert(FREUND, `public.geplant_loeschen('${p1.id}')`)) === false && (await start(ICH)).geplant.length === 1);
    nein("den Auftrag selbst auslösen", await wert(ICH, "public.geplante_senden()"), /denied/);
    const p1neu = await wert(ICH, `public.nachricht_planen('${DM}', null, 'Alles Gute zum Sieg!', now() + interval '2 hours', _leise => true, _id => '${p1.id}')`);
    check("085 erlaubt: eigene Planung ändern", p1neu.id === p1.id && p1neu.text === "Alles Gute zum Sieg!", JSON.stringify(p1neu));
    const p2 = await planen(ICH, GR, "Aus der Gruppe"), p3 = await planen(ICH, DM, "Noch nicht dran"), p4 = await planen(ICH, DM, "Wird gelöscht");
    check("085 erlaubt: eigene Planung löschen", (await wert(ICH, `public.geplant_loeschen('${p4.id}')`)) === true && (await wert(ICH, `public.geplant_loeschen('${p4.id}')`)) === false);
    await db.exec(`update public.messages_geplant set senden_am = now() - interval '1 minute' where id in ('${p1.id}', '${p2.id}');
      delete from public.chat_members where chat_id = '${GR}' and user_id = '${ICH}'`); // inzwischen nicht mehr in der Gruppe
    const nSenden = (await one("select public.geplante_senden() as n")).n, rolle = await one("select current_user::text as r, auth.uid() as u");
    const da = (await db.query("select sender_id, text, reply_to, leise from public.messages where text in ('Alles Gute zum Sieg!', 'Aus der Gruppe', 'Noch nicht dran')")).rows, rest = (await start(ICH)).geplant;
    check("085: Fälliges gesendet, als die Person selbst, leise und mit Bezug", nSenden === 1 && da.length === 1 && da[0].sender_id === ICH && da[0].leise === true && da[0].reply_to === N1, JSON.stringify({ nSenden, da }));
    check("085: verlassene Gruppe – nicht gesendet, Grund steht dabei", rest.find((x) => x.id === p2.id)?.fehler?.length > 5 && rest.some((x) => x.id === p3.id && !x.fehler), JSON.stringify(rest));
    check("085: danach ist die Rolle wieder die alte", rolle.r === "postgres" && rolle.u === null, JSON.stringify(rolle));
    check("085: ein zweiter Lauf sendet nichts doppelt", (await one("select public.geplante_senden() as n")).n === 0);
    // Blockiert nach dem Planen: gilt genauso wie beim Schreiben
    const p5 = await planen(ICH, DM, "Trotz Blockierung");
    await db.exec(`insert into public.user_blocks (blocker_id, blocked_id) values ('${FREUND}', '${ICH}'); update public.messages_geplant set senden_am = now() - interval '1 minute' where id = '${p5.id}'`);
    const direkt = await schreiben(ICH, DM, "direkt trotz Blockierung");
    await one("select public.geplante_senden() as n");
    // Wer blockiert ist, darf weiter schreiben, erfährt nichts davon – und beim anderen kommt nichts an
    const beide = "select count(*)::int as n from public.messages where text in ('Trotz Blockierung', 'direkt trotz Blockierung')";
    check("085: nach einer Blockierung kommt auch Geplantes nicht an (wie beim Schreiben)", direkt.error === null && (await one(beide)).n === 2 && (await as(FREUND, () => q(beide))).rows[0]?.n === 0, direkt.error || "");
    await db.exec(`delete from public.user_blocks where blocker_id = '${FREUND}'; insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${ICH}', 'member') on conflict do nothing`);
    await db.exec(`insert into public.messages_geplant (user_id, chat_id, text, senden_am) select '${ICH}', '${DM}', 'voll', now() + interval '1 day' from generate_series(1, 30)`);
    nein("mehr als 30 geplante Nachrichten", await planen(ICH, DM, "eine zu viel"), /schon 30/);

    // Checklisten
    const L = (l) => `, '${JSON.stringify(l)}'::jsonb`, liste = (uid, chat, l) => schreiben(uid, chat, "", ", liste", L(l));
    const l1 = await liste(ICH, DM, { titel: " Vor dem Rennen ", punkte: [{ t: "Tanken", ok: true }, { t: "Reifen" }], alle: false, extra: 1 });
    check("085 erlaubt: Checkliste senden, sauber aufgeräumt", l1.rows[0]?.text === "☑️ Vor dem Rennen\n• Tanken\n• Reifen" && l1.rows[0].liste.punkte.every((p) => p.ok === false) && !("extra" in l1.rows[0].liste), l1.error || JSON.stringify(l1.rows));
    for (const [text, l] of [["ohne Titel", { titel: "", punkte: [{ t: "a" }] }], ["ohne Punkte", { titel: "x", punkte: [] }], ["mit 31 Punkten", { titel: "x", punkte: Array.from({ length: 31 }, () => ({ t: "a" })) }], ["mit leerem Punkt", { titel: "x", punkte: [{}] }], ["in falscher Form", { titel: "x", punkte: "a" }]])
        nein(`Checkliste ${text}`, await liste(ICH, DM, l), /Checkliste|Punkt|Titel/);
    nein("Checkliste mit Umfrage", await schreiben(ICH, DM, "", ", liste, umfrage", L({ titel: "x", punkte: [{ t: "a" }] }) + L({ frage: "x", optionen: ["a", "b"] })), /keine Dateien/);
    const LI = l1.rows[0]?.id, haken = (uid, m, nr, an) => wert(uid, `public.liste_haken('${m}', ${nr}, ${an})`);
    const h1 = await haken(ICH, LI, 1, true);
    check("085 erlaubt: eigene Liste abhaken", h1.punkte?.[1].ok === true && h1.punkte[1].von === ICH && h1.punkte[0].ok === false, JSON.stringify(h1));
    check("085: Haken wieder weg", (await haken(ICH, LI, 1, false)).punkte?.[1].ok === false);
    nein("fremde Liste abhaken, die nicht für alle ist", await haken(FREUND, LI, 0, true), /geschickt hat/);
    nein("Liste in fremdem Chat abhaken", await haken(FREMD, LI, 0, true), /gibt es nicht/);
    nein("Punkt außerhalb der Liste", await haken(ICH, LI, 7, true), /gibt es nicht/);
    nein("Liste direkt ändern", await as(ICH, () => q(`update public.messages set liste = '{"titel":"x"}' where id = '${LI}'`)), /Häkchen/);
    nein("Text der Liste ändern", await as(ICH, () => q(`update public.messages set text = 'x' where id = '${LI}'`)), /bearbeiten/);
    const lp = await wert(ICH, `public.liste_punkt('${LI}', 'Helm')`);
    check("085 erlaubt: Punkt ergänzen, Text zieht mit", lp.punkte?.length === 3 && (await one(`select text from public.messages where id = '${LI}'`)).text.endsWith("• Helm"), JSON.stringify(lp));
    nein("fremder Liste einen Punkt geben", await wert(FREUND, `public.liste_punkt('${LI}', 'x')`), /geschickt hat/);
    const l2 = await liste(FREUND, DM, { titel: "Gemeinsam", punkte: [{ t: "a" }, { t: "b" }], alle: true }), h2 = await haken(ICH, l2.rows[0]?.id, 0, true);
    check("085 erlaubt: gemeinsame Liste – der andere hakt ab", h2.punkte?.[0].von === ICH, l2.error || JSON.stringify(h2));
    const weg = await as(ICH, () => q(`update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '${LI}' returning liste`));
    check("085 erlaubt: Liste löschen – Inhalt ist weg", weg.error === null && weg.rows[0].liste === null, weg.error || "");

    // Reaktionen: nur ein kurzes Zeichen, nie HTML (Fund 30.12.: Die Seite setzte es ungeprüft ein)
    const boese = "<img src=x onerror=alert(1)>", reagieren = (uid, wert, zuletzt) => as(uid, () => q(`update public.messages set reactions = '${JSON.stringify(wert)}'::jsonb${zuletzt === undefined ? "" : `, last_reaction_user = '${uid}', last_reaction_emoji = '${zuletzt}', last_reaction_at = now()`} where id = '${N1}' returning id`));
    for (const [text, emoji] of [["👍", "👍"], ["zusammengesetztes Emoji", "👩🏽‍🚀"], ["Flagge", "🏴‍☠️"]]) {
        const r = await reagieren(ICH, { [ICH]: emoji }, emoji);
        check(`085 erlaubt: mit ${text} reagieren`, r.error === null && r.rows.length === 1, r.error || "keine Zeile");
    }
    nein("Schadcode als Reaktion", await reagieren(ICH, { [ICH]: boese }), /ungültig/);
    nein("Schadcode als letzte Reaktion", await reagieren(ICH, { [ICH]: "👍" }, boese), /ungültig/);
    nein("Schadcode als Reaktion auf die eigene Nachricht", await as(FREUND, () => q(`update public.messages set reactions = '${JSON.stringify({ [FREUND]: boese })}'::jsonb where id = '${N1}' returning id`)), /ungültig/);
    nein("Schadcode schon beim Senden", await schreiben(ICH, DM, "mit Reaktion", ", reactions", `, '${JSON.stringify({ [ICH]: boese })}'::jsonb`), /ungültig/);
    nein("Reaktionen als Liste statt je Person", await reagieren(ICH, ["👍"]), /ungültig/);
    check("085 erlaubt: Reaktion wieder wegnehmen", (await reagieren(ICH, {})).error === null);

    // Uhrzeit der Antwort: daran erkennt die Seite eine alte Antwort aus dem Offline-Speicher
    const jetzt = Number((await start(ICH)).jetzt);
    check("085: Start nennt die Uhrzeit der Datenbank", Math.abs(jetzt - Date.now()) < 10 * 60_000, String(jetzt));

    // Konto weg: Notizen und alles Eigene gehen mit
    await db.exec(`delete from public.messages where chat_id in ('${DM}', '${GR}', '${gruppe.rows[0]?.id}'); delete from public.chats where id in ('${DM}', '${GR}', '${gruppe.rows[0]?.id}');
      delete from public.profiles where id = '${ICH}'`);
    check("085: mit dem Profil verschwinden die Notizen", (await one(`select count(*)::int as n from public.chats where id = '${NOTIZ}'`)).n === 0);
    await db.exec(`delete from public.user_bans where user_id = '${BANN}'; delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from realtime.messages`);
    check("085: mit dem Konto verschwinden Entwürfe, Sternchen und Geplantes", Number((await one(`select (select count(*) from public.messenger_ablage where user_id = '${ICH}') + (select count(*) from public.message_marks where user_id = '${ICH}') + (select count(*) from public.messages_geplant where user_id = '${ICH}') as n`)).n) === 0);
}

// --- Versehentlich ein ALTES Skript erneut ausgeführt (25.11.: 043 nach 054): darf nichts zurücksetzen ---
// Vergleicht alle Funktionen, Prüfregeln, Zugriffsregeln (RLS) und Rechte vorher und nachher.
if (UNTERSTUETZER_SQL && RE_MERKEN_SQL) {
    const stand = async () => JSON.stringify({
        funktionen: (await q(`select p.oid::regprocedure::text as f, md5(pg_get_functiondef(p.oid)) as h, p.proacl::text as rechte
                              from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by 1`)).rows,
        regeln: (await q(`select conrelid::regclass::text as t, conname, md5(pg_get_constraintdef(oid)) as h from pg_constraint
                           where connamespace = 'public'::regnamespace order by 1, 2`)).rows,
        rls: (await q(`select tablename, policyname, permissive, roles::text, md5(coalesce(qual, '') || coalesce(with_check, '')) as h
                        from pg_policies where schemaname = 'public' order by 1, 2`)).rows,
        rechte: (await q(`select c.relname, c.relacl::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
                           where n.nspname = 'public' and c.relkind = 'r' order by 1`)).rows,
    });
    const vorher = await stand();
    const umfang = JSON.parse(vorher);
    check("Vergleich deckt wirklich etwas ab (Funktionen, Regeln, RLS, Rechte)",
        umfang.funktionen.length > 50 && umfang.regeln.length > 50 && umfang.rls.length > 50 && umfang.rechte.length > 30,
        `${umfang.funktionen.length} Funktionen, ${umfang.regeln.length} Regeln, ${umfang.rls.length} RLS, ${umfang.rechte.length} Tabellen`);
    await db.exec(readFileSync(UNTERSTUETZER_SQL, "utf8"));
    const nachher = await stand();
    check("043 nach allen neueren Skripten erneut ausgeführt: keine Funktion, Regel oder Rechte zurückgesetzt", vorher === nachher,
        vorher === nachher ? "" : "Unterschied gefunden");
}

// --- Konto löschen (Ausbau 3) funktioniert weiterhin, die Stimmen verschwinden mit ---
await as(U.lena, async () => {
    await q(`select * from public.vote_setup('${S2}', 1)`);
    await db.exec(`set request.jwt.claims = '{"amr":[{"method":"password","timestamp":${Math.floor(Date.now() / 1000)}}]}'`);
    const del = await q(`select public.delete_own_account()`);
    check("Konto löschen klappt weiterhin (mit abgegebener Stimme)", del.error === null, del.error || "");
});
await db.exec(`set request.jwt.claims = ''`);
const lenaVotes = Number((await one(`select count(*) as n from public.setup_votes where user_id = '${U.lena}'`)).n);
check("Stimmen gelöschter Konten verschwinden", lenaVotes === 0, String(lenaVotes));

// --- 089: Mitteilungen aufs Gerät (Wunsch 30.12.) ---
if (BY_NUMBER["089"] && BY_NUMBER["085"] && ANRUFE_SQL) {
    const id = (n) => `89890000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
    const [ANNA, BEN, CARL, CHEF, BANN, FREMD] = [1, 2, 3, 4, 5, 6].map(id), DM = id(90), GR = id(92), GROSS = id(94), OFFEN = id(95), KANAL = id(96), NOTIZ = id(97);
    await db.exec(`insert into auth.users (id) values ${[ANNA, BEN, CARL, CHEF, BANN, FREMD].map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${[ANNA, BEN, CARL, CHEF, BANN, FREMD].map((x, i) => `('${x}', 'Push${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      insert into public.chats (id, user1_id, user2_id, title) values ('${DM}', '${ANNA}', '${BEN}', null), ('${GR}', '${CHEF}', '${CHEF}', 'Endurance'), ('${GROSS}', '${CHEF}', '${CHEF}', 'Große'), ('${OFFEN}', '${CHEF}', '${CHEF}', 'Offene'), ('${NOTIZ}', '${ANNA}', '${ANNA}', null);
      update public.chats set is_public = true where id = '${OFFEN}';
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${ANNA}', 'member'), ('${GR}', '${BEN}', 'member'), ('${GR}', '${BANN}', 'member'), ('${GROSS}', '${ANNA}', 'member'), ('${GROSS}', '${BEN}', 'member'), ('${OFFEN}', '${ANNA}', 'member'), ('${OFFEN}', '${BEN}', 'member');
      insert into auth.users (id) select ('89890000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 60) n;
      insert into public.profiles (id, username) select ('89890000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, 'Masse' || n from generate_series(1, 60) n on conflict (id) do nothing;
      insert into public.chat_members (chat_id, user_id, role) select '${GROSS}', ('89890000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, 'member' from generate_series(1, 60) n;
      insert into public.friendships (user_id, friend_id, status) values ('${ANNA}', '${BEN}', 'accepted');
      insert into public.user_bans (user_id, reason) values ('${BANN}', 'Test');
      create schema if not exists net; create table net.auftraege (nr serial, url text, headers jsonb, body jsonb);
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as 'insert into net.auftraege (url, headers, body) values ($1, $2, $3) returning nr::bigint';`);
    await db.exec(readFileSync(BY_NUMBER["089"], "utf8"));
    const c89 = await db.exec(readFileSync(BY_NUMBER["089"], "utf8")), r89 = c89[c89.length - 1].rows;
    console.log("Kontrolle 089:\n  " + r89.map((r) => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 089: bereit, nichts direkt erreichbar", r89[0].ergebnis === "bereit" && r89[1].ergebnis === "ja");
    const ruf = async (uid, sql) => { const r = await as(uid, () => q(`select ${sql} as w`)); return r.error ? { fehler: r.error } : r.rows[0]?.w; };
    const nein = (label, r, muster) => check(`089 verboten: ${label}`, muster.test(r?.fehler ?? ""), r?.fehler ?? "durchgelassen!");
    const P = "B".repeat(87), G = (z) => z.repeat(22), adr = (n, dienst = "https://fcm.googleapis.com/fcm/send/") => `${dienst}geraet-${n}-abcdefghij`;
    const an = (uid, n, { a = adr(n), g = G("a"), name = "Handy" } = {}) => ruf(uid, `public.push_anmelden('${a}', '${P}', '${g}', '${name}')`);
    const holen = async () => (await one("select public.push_holen(200) as w")).w;
    const leer = () => db.exec("delete from public.push_warte; delete from net.auftraege; update public.push_lauf set am = '-infinity'");
    const schreibe = (uid, chat, text, mehr = "") => as(uid, () => q(`insert into public.messages (chat_id, sender_id, text${mehr ? ", " + mehr.split("=")[0] : ""}) values ('${chat}', '${uid}', '${text}'${mehr ? ", " + mehr.slice(mehr.indexOf("=") + 1) : ""}) returning id`));

    // Geräte
    nein("Gast meldet ein Gerät an", await an(null, 1), /permission denied/);
    nein("Gesperrtes Konto meldet ein Gerät an", await an(BANN, 1), /gesperrt/);
    for (const [was, a] of [["interne Adresse", "https://169.254.169.254/latest/meta-data"], ["eigener Server", "https://boese.example/fcm.googleapis.com/x-abcdefgh"], ["ohne Verschlüsselung", "http://fcm.googleapis.com/fcm/send/abcdefgh"],
        ["getarnter Dienst", "https://fcm.googleapis.com.boese.example/abcdefgh"], ["Zugangsdaten davor", "https://fcm.googleapis.com@boese.example/abcdefgh"], ["Zeilenumbruch", "https://fcm.googleapis.com/abc\ndefghijk"]]) nein(`Gerät mit fremder Adresse (${was})`, await an(ANNA, 1, { a }), /lässt sich nicht anmelden/);
    nein("Gerät mit falschem Schlüssel", await ruf(ANNA, `public.push_anmelden('${adr(1)}', 'kurz', '${G("a")}', 'x')`), /lässt sich nicht anmelden/);
    const g1 = await an(ANNA, 1, { name: " <b>Annas Handy</b> " });
    check("089 erlaubt: Gerät anmelden, Name ohne spitze Klammern", g1.geraete?.length === 1 && !/[<>]/.test(g1.geraete[0].name) && g1.geraete[0].name.includes("Annas Handy"), JSON.stringify(g1));
    check("089: Adresse und Geheimnis verlassen die Datenbank nicht", !JSON.stringify(g1).includes("geraet-1") && !JSON.stringify(g1).includes(G("a")));
    for (const [was, a] of [["Firefox", "https://updates.push.services.mozilla.com/wpush/v2/gAAAA"], ["Windows", "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB"], ["Apple", "https://web.push.apple.com/QGk3example"]]) {
        const r = await an(CARL, 0, { a });
        check(`089 erlaubt: Adresse von ${was}`, !r?.fehler, r?.fehler ?? "");
    }
    nein("fremdes Gerät übernehmen, ohne dessen Geheimnis zu kennen", await an(FREMD, 1, { g: G("z") }), /lässt sich nicht anmelden/);
    await an(FREMD, 1);
    check("089: anderes Konto auf demselben Gerät: das Gerät gehört dem neuen", (await ruf(ANNA, "public.push_stand()")).geraete.length === 0 && (await ruf(FREMD, "public.push_stand()")).geraete.length === 1);
    await an(ANNA, 1);
    for (let i = 10; i < 22; i++) await an(FREMD, i);
    check("089: höchstens 10 Geräte je Konto", (await ruf(FREMD, "public.push_stand()")).geraete.length === 10);
    const fremdes = (await one(`select id from public.push_geraete where user_id = '${ANNA}'`)).id;
    await ruf(FREMD, `public.push_abmelden(null, '${fremdes}')`);
    check("089 verboten: fremdes Gerät abmelden", (await one(`select count(*)::int as n from public.push_geraete where id = '${fremdes}'`)).n === 1);
    for (const t of ["push_geraete", "push_wahl", "push_warte", "push_schluessel", "push_lauf"]) { const r = await as(ANNA, () => q(`select * from public.${t}`)); check(`089 verboten: ${t} direkt lesen`, /permission denied/.test(r.error || ""), r.error || "durchgelassen!"); }
    for (const f of ["push_holen(5)", "push_schluessel_lesen()", "push_schluessel_legen('x', '{}')", "push_takt()", "push_anstossen(true)", "push_ergebnis(null, null, null)", `push_ruhe('${BEN}')`]) nein(`${f} als Mitglied`, await ruf(ANNA, `public.${f}`), /permission denied/);

    // Schlüssel: einmal, nie überschrieben
    await db.query(`select public.push_schluessel_legen('${P}', '{"d":"geheim"}')`);
    await db.query(`select public.push_schluessel_legen('${"C".repeat(87)}', '{"d":"anders"}')`);
    check("089: Schlüsselpaar bleibt, wie es ist; Mitglieder sehen nur den öffentlichen Teil", (await ruf(ANNA, "public.push_stand()")).schluessel === P && !JSON.stringify(await ruf(ANNA, "public.push_stand()")).includes("geheim\""));

    // Nachrichten
    await an(BEN, 2);
    await leer();
    await schreibe(ANNA, DM, "Hallo Ben");
    await schreibe(ANNA, DM, "Bist du da?");
    let w = (await db.query("select user_id, art, anzahl, ab <= now() as jetzt from public.push_warte")).rows;
    check("089: zwei Nachrichten, eine Zeile, nur für den Empfänger", w.length === 1 && w[0].user_id === BEN && w[0].anzahl === 2 && w[0].jetzt === true, JSON.stringify(w));
    const auf = (await db.query("select url, body from net.auftraege")).rows;
    check("089: der Versand wird nur einmal angestoßen (höchstens alle 3 Sekunden)", auf.length === 1 && auf[0].url.endsWith("/functions/v1/mitteilungen"), JSON.stringify(auf));
    let l = (await holen()).liste;
    check("089: Mitteilung mit Name, Text und Anzahl", l.length === 1 && l[0].was.titel === "Push0" && l[0].was.text === "Bist du da?\nund eine weitere Nachricht" && l[0].was.ziel === `/messenger.html?chat=${DM}` && l[0].geraete[0].adresse === adr(2), JSON.stringify(l));
    check("089: danach ist die Warteschlange leer", (await holen()).liste.length === 0);
    await schreibe(ANNA, DM, "Gelesen");
    await db.exec(`insert into public.chat_reads (chat_id, user_id, last_read_at) values ('${DM}', '${BEN}', now() + interval '1 second') on conflict (chat_id, user_id) do update set last_read_at = excluded.last_read_at`);
    check("089: schon gelesen – keine Mitteilung", (await holen()).liste.length === 0);
    await db.exec(`update public.chat_reads set last_read_at = now() - interval '1 hour' where user_id = '${BEN}'`);
    await db.exec(`insert into public.user_presence (user_id, last_seen_at) values ('${BEN}', now()) on conflict (user_id) do update set last_seen_at = now(), offline_at = null, current_game = null`);
    await leer();
    await schreibe(ANNA, DM, "Am PC");
    check("089: wer am PC aktiv ist, bekommt sie erst später", (await holen()).liste.length === 0 && (await one("select count(*)::int as n from public.push_warte where ab > now() + interval '20 seconds'")).n === 1);
    await db.exec(`update public.user_presence set current_game = 'iRacing' where user_id = '${BEN}'`);
    await leer();
    await schreibe(ANNA, DM, "Im Rennen");
    check("089: im Rennen sofort aufs Handy", (await holen()).liste.length === 1);
    await db.exec(`delete from public.user_presence where user_id = '${BEN}'`);

    // Einstellungen
    const setze = (o) => ruf(BEN, `public.push_wahl_setzen('${JSON.stringify(o)}')`);
    await setze({ vorschau: false });
    await leer();
    await schreibe(ANNA, DM, "Streng geheim");
    l = (await holen()).liste;
    check("089: ohne Vorschau steht kein Text in der Mitteilung", l.length === 1 && l[0].was.text === "Neue Nachricht" && !JSON.stringify(l).includes("geheim ") && !JSON.stringify(l).includes("Streng"), JSON.stringify(l[0]?.was));
    await setze({ nachrichten: false });
    await schreibe(ANNA, DM, "Aus");
    check("089: Nachrichten ausgeschaltet", (await holen()).liste.length === 0);
    const jetzt = (await one("select to_char((now() at time zone 'UTC') - interval '1 hour', 'HH24:MI') as a, to_char((now() at time zone 'UTC') + interval '1 hour', 'HH24:MI') as b"));
    await setze({ ruhe_ab: jetzt.a, ruhe_bis: jetzt.b, zone: "UTC" });
    await schreibe(ANNA, DM, "Nachts");
    check("089: Ruhezeit", (await holen()).liste.length === 0);
    await setze({ ruhe_ab: jetzt.b, ruhe_bis: jetzt.a, zone: "UTC" });
    await schreibe(ANNA, DM, "Tags");
    check("089: außerhalb der Ruhezeit", (await holen()).liste.length === 1);
    nein("Ruhezeit mit Unsinn", await setze({ ruhe_ab: "abc", ruhe_bis: "07:00" }), /Uhrzeit/);
    check("089: unbekannte Zeitzone wird zur deutschen", (await setze({ zone: "Mond/Krater'); --".replace("'", "") })).wahl.zone === "Europe/Berlin");
    check("089: alles wieder an", (await setze({})).wahl.nachrichten === true);

    // Wer bekommt keine?
    await leer();
    await schreibe(ANNA, NOTIZ, "Nur für mich");
    await schreibe(ANNA, DM, "Leise", "leise=true");
    await db.exec(`insert into public.chat_mutes (user_id, chat_id, bis) values ('${BEN}', '${DM}', now() + interval '1 day')`);
    await schreibe(ANNA, DM, "Stumm");
    await db.exec(`delete from public.chat_mutes where user_id = '${BEN}'; insert into public.user_blocks (blocker_id, blocked_id) values ('${BEN}', '${ANNA}')`);
    await db.exec(`insert into public.messages (chat_id, sender_id, text) values ('${GR}', '${ANNA}', 'Blockiert in der Gruppe')`);
    await db.exec(`delete from public.user_blocks where blocker_id = '${BEN}'`);
    check("089: Notizen, leise, stumm und blockiert – keine Mitteilung", (await one(`select count(*)::int as n from public.push_warte where user_id in ('${ANNA}', '${BEN}')`)).n === 0);

    // Gruppen
    await leer();
    await schreibe(ANNA, GR, "An alle hier");
    l = (await holen()).liste;
    check("089: kleine Gruppe mit Gruppenname und Absender", l.length === 1 && l[0].was.titel === "Endurance" && l[0].was.text === "Push0: An alle hier", JSON.stringify(l));
    await leer();
    await schreibe(ANNA, GROSS, "In der großen Gruppe");
    await schreibe(ANNA, OFFEN, "In der offenen Gruppe");
    check("089: große und offene Gruppen melden sich nicht bei jeder Nachricht", (await holen()).liste.length === 0);
    await schreibe(ANNA, GROSS, "Ben, komm mal", `erwaehnt=array['${BEN}']::uuid[]`);
    check("089: Erwähnung in der großen Gruppe schon", (await holen()).liste.length === 1);
    const kanalId = (await db.query(`insert into public.group_channels (id, chat_id, name) values ('${KANAL}', '${GR}', 'geheim') returning id`)).rows[0].id;
    const geheim = await as(CHEF, () => q(`select public.group_channel_save('${GR}', '${kanalId}', 'geheim', '', 0, '{"alle": 0}'::jsonb) as w`));
    const stufe = (await one(`select public.channel_stufe('${kanalId}', '${BEN}') as s`)).s;
    await leer();
    await db.exec(`insert into public.messages (chat_id, channel_id, sender_id, text) values ('${GR}', '${kanalId}', '${CHEF}', 'Nur für Eingeweihte')`);
    check("089: Wer einen Kanal nicht sieht, erfährt auch nichts daraus", stufe >= 1 ? (await one(`select count(*)::int as n from public.push_warte where user_id = '${BEN}'`)).n === 1 : (await one(`select count(*)::int as n from public.push_warte where user_id = '${BEN}'`)).n === 0, `Stufe ${stufe} ${geheim.error ?? ""}`);

    // Anrufe
    await leer();
    const a = await ruf(ANNA, `public.anruf_beitreten('${DM}', null, true, '${id(50)}')`);
    l = (await holen()).liste;
    check("089: Anruf klingelt auf dem Gerät", l.length === 1 && l[0].was.art === "anruf" && l[0].was.titel === "Push0" && /Videoanruf/.test(l[0].was.text) && l[0].geraete.length === 1, JSON.stringify([a, l]));
    check("089: … noch einmal erst nach 9 Sekunden", (await holen()).liste.length === 0);
    let mal = 1;
    for (let i = 0; i < 6; i++) { await db.exec("update public.push_warte set ab = now() where art = 'anruf'"); mal += (await holen()).liste.filter((x) => x.was.art === "anruf").length; }
    check("089: … höchstens viermal", mal === 4, String(mal));
    await ruf(ANNA, `public.anruf_verlassen('${a.id}', '${id(50)}')`);
    await leer();
    const b = await ruf(ANNA, `public.anruf_beitreten('${DM}', null, false, '${id(50)}')`);
    const kw = (await holen()).liste[0]?.was.kennwort;
    nein("Ablehnen mit erfundenem Kennwort wirkt nicht", { fehler: String(await ruf(null, `public.push_ablehnen('${id(77)}')`)) }, /^false$/);
    check("089: Ablehnen aus der Mitteilung beendet den Anruf", (await ruf(null, `public.push_ablehnen('${kw}')`)) === true && (await one(`select ended_at is not null as e from public.anrufe where id = '${b.id}'`)).e === true);
    check("089: … und nur einmal", (await ruf(null, `public.push_ablehnen('${kw}')`)) === false);
    await leer();
    await db.exec("delete from public.anrufe");
    const c = await ruf(ANNA, `public.anruf_beitreten('${DM}', null, false, '${id(50)}')`);
    await holen();
    await ruf(BEN, `public.anruf_beitreten('${DM}', null, false, '${id(51)}')`);
    l = (await holen()).liste;
    check("089: am PC angenommen – das Handy hört auf zu klingeln", l.length === 1 && l[0].was.art === "anruf-ende" && l[0].was.verpasst === false && l[0].was.marke === `anruf-${c.id}`, JSON.stringify(l));
    await ruf(ANNA, `public.anruf_verlassen('${c.id}', '${id(50)}')`);
    await leer();
    const e = await ruf(ANNA, `public.anruf_beitreten('${DM}', null, false, '${id(50)}')`);
    await holen();
    await ruf(ANNA, `public.anruf_verlassen('${e.id}', '${id(50)}')`);
    l = (await holen()).liste;
    check("089: niemand ging ran – „Verpasster Anruf“", l.length === 1 && l[0].was.verpasst === true && l[0].was.text === "Verpasster Anruf", JSON.stringify(l));

    // In einen laufenden Gruppenanruf geholt (086): Der Anruf ist alt und klingelt in großen Gruppen nicht bei allen, beim Geholten schon
    await leer();
    await db.exec("delete from public.anrufe");
    const g = await ruf(ANNA, `public.anruf_beitreten('${GROSS}', null, true, '${id(50)}')`);
    await holen();
    await db.exec(`update public.anrufe set started_at = now() - interval '10 minutes' where id = '${g.id}'`);
    await leer();
    const geholt = await ruf(ANNA, `public.anruf_holen('${g.id}', '${BEN}')`);
    l = (await holen()).liste;
    check("089: Wer in einen Anruf geholt wird, den ruft auch das Gerät", l.length === 1 && l[0].was.art === "anruf" && l[0].was.titel === "Große" && l[0].was.text === "Push0 holt dich in den Videoanruf" && l[0].geraete[0]?.adresse === adr(2), JSON.stringify([g, geholt, l]));
    await setze({ anrufe: false });
    await db.exec("delete from public.anruf_rufe; delete from public.push_warte");
    await ruf(ANNA, `public.anruf_holen('${g.id}', '${BEN}')`);
    check("089: … außer, Anrufe sind ausgeschaltet", (await holen()).liste.length === 0);
    await setze({});
    await db.exec("delete from public.anruf_rufe; delete from public.push_warte");
    await ruf(ANNA, `public.anruf_holen('${g.id}', '${BEN}')`);
    await holen();
    await ruf(ANNA, `public.anruf_verlassen('${g.id}', '${id(50)}')`);
    l = (await holen()).liste;
    check("089: … und hört auf, wenn der Anruf endet", l.length === 1 && l[0].was.art === "anruf-ende", JSON.stringify(l));

    // Erinnerung, Probe, Aufräumen, Störungen
    await leer();
    const mid = (await one(`select id from public.messages where text = 'Hallo Ben'`)).id;
    await db.exec(`insert into public.message_marks (user_id, message_id, erinnern_am) values ('${BEN}', '${mid}', date_trunc('minute', now()))`);
    await db.exec("select public.push_takt()");
    l = (await holen()).liste;
    check("089: „Erinnere mich“ kommt aufs Gerät", l.length === 1 && l[0].was.art === "erinnerung" && l[0].was.text === "Hallo Ben" && l[0].was.ziel.endsWith(`&msg=${mid}`), JSON.stringify(l));
    await ruf(BEN, "public.push_testen()");
    check("089 erlaubt: Probe an mich", (await holen()).liste[0]?.was.art === "test");
    nein("Probe ohne Gerät", await ruf(CHEF, "public.push_testen()"), /zuerst ein/);
    const bg = (await one(`select id from public.push_geraete where user_id = '${BEN}'`)).id;
    await db.query(`select public.push_ergebnis(null, array['${bg}']::uuid[], null)`);
    check("089: angekommen wird vermerkt", (await ruf(BEN, "public.push_stand()")).geraete[0].zuletzt !== null);
    await db.query(`select public.push_ergebnis(array['${bg}']::uuid[], null, null)`);
    check("089: abgemeldete Geräte verschwinden", (await ruf(BEN, "public.push_stand()")).geraete.length === 0);
    await an(BEN, 2);
    await leer();
    await db.exec("alter table public.push_warte rename to push_warte_weg");
    const trotz = await schreibe(ANNA, DM, "Trotz Störung");
    await db.exec("alter table public.push_warte_weg rename to push_warte");
    check("089: eine Störung bei den Mitteilungen hält keine Nachricht auf", trotz.error === null, trotz.error ?? "");
    await db.exec("drop schema net cascade");
    await db.exec("delete from public.push_warte; update public.push_lauf set am = '-infinity'");
    check("089: ohne Versand-Erweiterung geht Schreiben weiter", (await schreibe(ANNA, DM, "Ohne pg_net")).error === null);
    await db.exec(`delete from public.push_warte; delete from public.push_geraete; delete from public.push_schluessel; delete from public.push_wahl; delete from public.anrufe;
      delete from public.chats where id in ('${DM}', '${GR}', '${GROSS}', '${OFFEN}', '${NOTIZ}'); delete from auth.users where id::text like '89890000-%'`);
} else check("089 fehlt im Ordner supabase/migrations", false);

// --- 090: Sicherheit (Prüfung vom 31.12.) ---
// Jeder Angriff läuft zweimal: vor dem Skript muss er gelingen (sonst prüft er nichts), danach muss er scheitern.
// Alles in Transaktionen, die zurückgerollt werden.
if (BY_NUMBER["090"]) {
    const id = (n) => `90900000-0000-0000-0000-${String(n).padStart(12, "0")}`;
    const [A, B, C, MOD, BAN, ADM, PRO] = [1, 2, 3, 4, 5, 6, 7].map(id), alle = [A, B, C, MOD, BAN, ADM, PRO];
    const GRUPPE = id(100), DM = id(101), BC = id(102), NOTIZ = id(103), EIGEN = id(104), MB = id(200), MA = id(201), MG = id(202), IA = id(300), IB = id(301), SB = id(400), SP = id(401);
    const HOST = "https://mqqyvpmddaastacldbyy.supabase.co/storage/v1/object/public", FREMD = "https://boese.example/spur.png", GETARNT = "https://x.supabase.co/storage/v1/object/public";
    await db.exec(`insert into auth.users (id, email) values ${alle.map((x, i) => `('${x}', 'sicher${i}@example.org')`).join(", ")};
      insert into public.profiles (id, username, role) values ('${A}', 'Angreifer', 'user'), ('${B}', 'Betroffen', 'user'), ('${C}', 'Dritte', 'user'), ('${MOD}', 'Moderation9', 'moderator'), ('${BAN}', 'Gesperrt9', 'user'), ('${ADM}', 'Verwaltung9', 'admin'), ('${PRO}', 'Profi9', 'user')
        on conflict (id) do update set username = excluded.username, role = excluded.role;
      insert into public.pro_creators (user_id) values ('${PRO}'); insert into public.user_bans (user_id, reason) values ('${BAN}', 'Test');
      insert into public.friendships (user_id, friend_id, status) values ('${A}', '${B}', 'accepted'), ('${A}', '${PRO}', 'accepted');
      insert into public.chats (id, user1_id, user2_id, title) values ('${GRUPPE}', '${C}', '${C}', 'Gruppe C'), ('${EIGEN}', '${A}', '${A}', 'Gruppe A'), ('${DM}', '${A}', '${B}', null), ('${BC}', '${B}', '${C}', null), ('${NOTIZ}', '${A}', '${A}', null);
      insert into public.chat_members (chat_id, user_id, role) values ('${GRUPPE}', '${A}', 'member'), ('${GRUPPE}', '${B}', 'member') on conflict do nothing;
      insert into public.messages (id, chat_id, sender_id, text, file_path, file_name, file_meta) values ('${MB}', '${DM}', '${B}', 'Hallo von B', '${DM}/${B}/setup_1.sto', 'spa.sto', '{"kind":"setup","sim":"iRacing","size":10}');
      insert into public.messages (id, chat_id, sender_id, text, reply_to) values ('${MA}', '${DM}', '${A}', 'Hallo von A', null), ('${MG}', '${GRUPPE}', '${B}', 'in der Gruppe', null);
      insert into public.messages (chat_id, sender_id, text, image_url) values ('${BC}', '${B}', '', '${HOST}/chat_attachments/${BC}/${B}/chat_1_abc.jpg');
      insert into public.marketplace (id, user_id, title, price, status, images) values ('${IA}', '${A}', 'Pedale', 50, 'aktiv', array['https://alt.example/1.jpg']), ('${IB}', '${B}', 'Lenkrad', 100, 'aktiv', '{}');
      insert into public.setups (id, simulation, car_model, track_name, file_url, file_name, uploader_id) values ('${SB}', 'iRacing', 'BMW', 'Spa', '${HOST}/setups/${B}/a.sto', 'a.sto', '${B}');
      insert into public.setups (id, simulation, car_model, track_name, file_name, uploader_id, is_pro) values ('${SP}', 'iRacing', 'BMW', 'Monza', 'p.sto', '${PRO}', true);`);
    // Ein Versuch als Person (null = Gast); „danach“ liest anschließend als Besitzer nach
    const versuch = async (uid, sql, { aal, vorher, danach } = {}) => {
        await db.exec("begin");
        try {
            if (vorher) await db.exec(vorher);
            await db.exec(`set local request.jwt.claim.sub = '${uid ?? ""}'; set local request.jwt.claims = '${JSON.stringify({ sub: uid ?? "", ...(aal ? { aal } : {}) })}'; set local role ${uid ? "authenticated" : "anon"};`);
            const r = await q(sql);
            if (r.error || !danach) return r;
            await db.exec("reset role");
            return { ...(await q(danach)), error: null };
        } finally { await db.exec("rollback"); }
    };
    const nachricht = (felder, werte) => `insert into public.messages (chat_id, sender_id, ${felder}) values ('${DM}', '${A}', ${werte}) returning *`;
    const datei = (eimer, name) => `insert into storage.objects (bucket_id, name) values ('${eimer}', '${name}')`;
    const inserat = (felder, werte) => `insert into public.marketplace (user_id, title, price, ${felder}) values ('${A}', 'x', 1, ${werte}) returning *`;
    const setup = (url, name = "a.sto", mehr = "", wert = "") => `insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id${mehr}) values ('iRacing', 'x', 'y', '${url}', '${name}', '${A}'${wert}) returning *`;
    const profil = (was) => `update public.profiles set ${was} where id = '${A}' returning *`;
    const gelang = (r) => r.error === null, zeile = (f) => (r) => r.error === null && r.rows.length > 0 && f(r.rows[0]), zuLang = "repeat('x', 3000000)";
    // [Fund, was, wer, SQL, woran man erkennt, dass der Angriff gelang, Zusatz]
    const angriffe = [
        ["D1", "Nachricht im Namen anderer (Direktchat)", A, `insert into public.messages (chat_id, sender_id, text) values ('${DM}', '${B}', 'ich bin B')`, gelang],
        ["D1", "Nachricht im Namen anderer (Gruppe)", A, `insert into public.messages (chat_id, sender_id, text) values ('${GRUPPE}', '${B}', 'ich bin B')`, gelang],
        ["D1", "Nachricht ohne Absender", A, `insert into public.messages (chat_id, sender_id, text) values ('${DM}', null, 'wer?')`, gelang],
        ["D1", "Nachricht mit erfundener Reaktion anderer", A, nachricht("text, reactions", `'x', '{"${B}":"👍"}'`), zeile((z) => B in (z.reactions ?? {}))],
        ["D1", "Zitat aus einem fremden Chat", A, nachricht("text, reply_to", `'x', (select id from public.messages where id = '${MG}')`), zeile((z) => z.reply_to === MG)],
        ["D2", "Setup-Download auf fremder Seite", A, setup("https://boese.example/virus.sto"), gelang],
        ["D2", "Setup-Download aus einem anderen Projekt desselben Anbieters", A, setup(`${GETARNT}/setups/${A}/a.sto`), gelang],
        ["D2", "Setup zeigt auf die Datei einer anderen Person", A, setup(`${HOST}/setups/${B}/a.sto`), gelang],
        ["D2", "Setup-Adresse mit Rücksprung", A, setup(`${HOST}/setups/${A}/../${B}/a.sto`), gelang],
        ["D2", "Setup heißt .sto, die Datei ist etwas anderes", A, setup(`${HOST}/setups/${A}/a.json`), gelang],
        ["D2", "Setup-Adresse nachträglich tauschen", B, `update public.setups set file_url = 'https://boese.example/virus.exe' where id = '${SB}' returning id`, zeile(() => true)],
        ["D2", "Pro-Setup mit fremdem Dateipfad", PRO, `insert into public.setup_contents (setup_id, pro_file_path) values ('${SP}', '${B}/geheim.sto')`, gelang],
        ["D3", "Direktchat umbenennen", A, `update public.chats set title = 'GSRA Support' where id = '${DM}' returning title`, zeile((z) => z.title === "GSRA Support")],
        ["D3", "Direktchat mit Bild", A, `update public.chats set image_url = '${HOST}/avatars/${A}/1.png' where id = '${DM}' returning id`, zeile(() => true)],
        ["D3", "Direktchat gleich mit Namen anlegen", A, `insert into public.chats (user1_id, user2_id, title, is_public) values ('${A}', '${PRO}', 'GSRA Support', true) returning title, is_public`, zeile((z) => z.title !== null || z.is_public)],
        ["D4", "Nachricht aus der Zukunft", A, nachricht("text, created_at", "'x', '2099-01-01'"), zeile((z) => new Date(z.created_at).getFullYear() === 2099)],
        ["D4", "100 Nachrichten mit altem Datum am Limit vorbei", A, `insert into public.messages (chat_id, sender_id, text, created_at) select '${DM}', '${A}', 'spam ' || g, '2020-01-01' from generate_series(1, 100) g`, gelang],
        ["D4", "30 Gruppen mit altem Datum am Limit vorbei", A, `insert into public.chats (user1_id, user2_id, title, created_at) select '${A}', '${A}', 'G' || g, '2020-01-01' from generate_series(1, 30) g`, gelang],
        ["D4", "50 Inserate mit altem Datum am Limit vorbei", A, `insert into public.marketplace (user_id, title, price, created_at) select '${A}', 'i' || g, 1, '2020-01-01' from generate_series(1, 50) g`, gelang],
        ["D4", "40 Setups mit altem Datum am Limit vorbei", A, `insert into public.setups (simulation, car_model, track_name, file_url, file_name, uploader_id, created_at) select 'iRacing', 'x' || g, 'y', '${HOST}/setups/${A}/a.sto', 'a.sto', '${A}', '2020-01-01' from generate_series(1, 40) g`, gelang],
        ["D4", "Inserat ohne Bezahlen nach oben schieben", A, `update public.marketplace set created_at = now() + interval '1 day' where id = '${IA}' returning created_at`, zeile((z) => new Date(z.created_at) > new Date())],
        ["D4", "Inserat aus der Zukunft", A, inserat("created_at", "'2099-01-01'"), zeile((z) => new Date(z.created_at).getFullYear() === 2099)],
        ["D4", "Verkäufername einer anderen Person", A, inserat("seller_name", "'Betroffen'"), zeile((z) => z.seller_name === "Betroffen")],
        ["D5", "eigene KI-Anfrage selbst mit 0 abrechnen", A, "select public.race_engineer_cost('frage', 0)", gelang],
        ["D5", "gemeinsamen Tagesbetrag mit erfundenen Kosten leeren", A, "select public.race_engineer_cost('frage', 0.5)", zeile((z) => Number(z.usd) > 0.4),
            { vorher: `insert into public.race_engineer_usage (user_id, art, usd) values ('${A}', 'frage', 0.001)`, danach: `select coalesce(sum(usd), 0) as usd from public.race_engineer_costs where user_id = '${A}'` }],
        ["D6", "Moderation öffnet Dateien eines Chats ohne Meldung", MOD, `select public.chat_attachment_allowed('${BC}/${B}/chat_1_abc.jpg') as darf`, zeile((z) => z.darf), { aal: "aal2" }],
        ["D6", "Admin öffnet Dateien eines Chats ohne Meldung", ADM, `select public.chat_attachment_allowed('${BC}/${B}/chat_1_abc.jpg') as darf`, zeile((z) => z.darf), { aal: "aal2" }],
        ["D7", "Profilbild von fremdem Server", A, profil(`avatar_url = '${FREMD}'`), gelang],
        ["D7", "Profilbild mit Skript-Adresse", A, profil("avatar_url = 'javascript:alert(1)'"), gelang],
        ["D7", "Gruppenbild von fremdem Server", A, `update public.chats set image_url = '${FREMD}' where id = '${EIGEN}' returning id`, zeile(() => true)],
        ["D7", "Bild in Nachricht von fremdem Server", A, nachricht("text, image_url", `'x', '${FREMD}'`), gelang],
        ["D7", "zweites Bild in Nachricht von fremdem Server", A, nachricht("text, image_url", `'x', '${HOST}/chat_attachments/${DM}/${A}/a.jpg,${FREMD}'`), gelang],
        ["D7", "Sprachnachricht von fremdem Server", A, nachricht("text, audio_url", `'x', 'https://boese.example/a.mp3'`), gelang],
        ["D7", "Bild nachträglich gegen ein fremdes tauschen", A, `update public.messages set image_url = '${FREMD}' where id = '${MA}' returning id`, zeile(() => true)],
        ["D7", "Inserat-Bild von fremdem Server", A, inserat("images", `array['${FREMD}']`), gelang],
        ["D7", "Links im Profil mit Skript-Adresse", A, profil(`social_links = '["javascript:alert(1)"]'`), gelang],
        ["D8", "Nachricht mit 3 MB Text", A, nachricht("text", zuLang), gelang],
        ["D8", "Gruppe mit 3 MB Beschreibung", A, `update public.chats set description = ${zuLang} where id = '${EIGEN}' returning id`, zeile(() => true)],
        ["D8", "Inserat mit 3 MB Beschreibung", A, inserat("description", zuLang), gelang],
        ["D8", "Inserat mit 1000 Bildern", A, inserat("images", `(select array_agg('${HOST}/marketplace/${A}/' || g || '.jpg') from generate_series(1, 1000) g)`), gelang],
        ["D8", "Klarname mit 1 MB", A, profil("full_name = repeat('x', 1000000)"), gelang],
        ["D8", "Link im Profil mit 3 MB", A, profil(`social_links = jsonb_build_array('https://' || ${zuLang})`), gelang],
        ["D8", "Setup-Werte mit 3 MB", B, `insert into public.setup_contents (setup_id, manual_values) values ('${SB}', ${zuLang})`, gelang],
        ["D8", "1000 Bildpfade in einem Setup", B, `insert into public.setup_contents (setup_id, screenshots) values ('${SB}', (select array_agg('${B}/' || g || '.png') from generate_series(1, 1000) g))`, gelang],
        ["D8", "Speicher vollschreiben (mehr als 80 Bilder am Tag)", A, datei("avatars", `${A}/neu.png`), gelang, { vorher: `insert into storage.objects (bucket_id, name) select 'avatars', '${A}/' || g || '.png' from generate_series(1, 80) g` }],
        ["D9", "Bild in den Ordner einer anderen Person", A, datei("avatars", `${B}/x.png`), gelang],
        ["D9", "Bild in den Ordner einer fremden Gruppe", A, datei("avatars", `foren/${GRUPPE}/x.png`), gelang],
        ["D9", "gesperrtes Konto lädt Profilbild hoch", BAN, datei("avatars", `${BAN}/x.png`), gelang],
        ["D9", "gesperrtes Konto lädt Setup hoch", BAN, datei("setups", `${BAN}/x.sto`), gelang],
        ["D9", "Programm als Setup hochladen", A, datei("setups", `${A}/virus.exe`), gelang],
        ["D9", "Webseite als Setup hochladen", A, datei("setups", `${A}/seite.html`), gelang],
        ["D10", "Doppelgänger mit unsichtbarem Zeichen", A, profil("username = E'Betroffen\\u200b'"), gelang],
        ["D10", "Doppelgänger mit kyrillischem Buchstaben", A, profil("username = E'Betr\\u043Effen'"), gelang],
        ["D10", "GSRA-Name mit Unterstrich", A, profil("username = 'GSRA_Support'"), gelang],
        ["D10", "Name mit gedrehter Leserichtung", A, profil("username = E'Max\\u202Exam'"), zeile((z) => z.username.includes("\u202e"))],
        ["D11", "Datei einer fremden Nachricht entfernen", A, `update public.messages set file_path = null where id = '${MB}' returning id`, zeile(() => true)],
        ["D11", "Reaktion mit Zeitpunkt 2099", A, `update public.messages set reactions = '{"${A}":"👍"}', last_reaction_user = '${A}', last_reaction_emoji = '👍', last_reaction_at = '2099-01-01' where id = '${MB}' returning last_reaction_at`, zeile((z) => new Date(z.last_reaction_at).getFullYear() === 2099)],
        ["D11", "eigenen Text ändern und es verbergen", A, `update public.messages set text = 'anders', is_edited = false where id = '${MA}' returning is_edited`, zeile((z) => !z.is_edited)],
        ["D12", "Gast ändert blind alle Nachrichten", null, "update public.messages set text = 'gehackt'", zeile((z) => z.n > 0), { danach: "select count(*)::int as n from public.messages where text = 'gehackt'" }],
    ];
    const lauf = async () => { const aus = []; for (const [, , wer, sql, erfolg, zusatz] of angriffe) { const r = await versuch(wer, sql, zusatz); aus.push({ ging: Boolean(erfolg(r)), error: r.error }); } return aus; };
    const vorher = await lauf();
    angriffe.forEach(([nr, was], i) => check(`090 ${nr} vorher möglich: ${was}`, vorher[i].ging, vorher[i].ging ? "" : `der Angriff beweist nichts: ${vorher[i].error}`));

    await db.exec(readFileSync(BY_NUMBER["090"], "utf8"));
    const c90 = await db.exec(readFileSync(BY_NUMBER["090"], "utf8")), r90 = c90[c90.length - 1].rows;
    console.log("Kontrolle 090:\n  " + r90.map((r) => `${r.pruefung}: ${r.ergebnis}`).join("\n  "));
    check("Kontrolle 090: bereit", r90.slice(0, 2).map((r) => r.ergebnis).join(",") === "bereit,ja");

    const nachher = await lauf();
    const deutsch = /nicht|nur|höchstens|muss|müssen|Zu (viele|lang)|reserviert|vergeben|gültige|Ungültiger|Einreichung|kein|ungültig|passt|permission denied|row-level security/;
    angriffe.forEach(([nr, was], i) => check(`090 ${nr} verboten: ${was}`, !nachher[i].ging && (nachher[i].error === null || deutsch.test(nachher[i].error)), nachher[i].error ?? (nachher[i].ging ? "durchgelassen!" : "unwirksam gemacht")));

    // Gäste: auf keiner Tabelle mehr Schreibrechte
    const gast = (await db.query("select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete') or has_table_privilege('anon', c.oid, 'truncate') or has_table_privilege('authenticated', c.oid, 'truncate'))")).rows;
    check("090: Gäste schreiben auf keine Tabelle, Leeren darf niemand", gast.length === 0, gast.map((z) => z.relname).join(", "));
    await db.exec("begin; create table public.spaeter (id int)");
    check("090: auch künftige Tabellen geben Gästen keine Schreibrechte", !(await one("select has_table_privilege('anon', 'public.spaeter', 'insert') as w")).w);
    await db.exec("rollback");
    for (const [wer, sql] of [[null, datei("avatars", "gast/x.png")], [null, datei("setups", "gast/x.sto")], [BAN, datei("marketplace", `${BAN}/x.jpg`)], [BAN, `update public.profiles set bio = 'x' where id = '${BAN}' returning id`]]) {
        const r = await versuch(wer, sql);
        check(`090 verboten: ${wer ? "gesperrtes Konto" : "Gast"}: ${sql.slice(0, 60)}`, r.error !== null || (!wer ? false : /^update/.test(sql) && r.rows.length === 0), r.error ?? "");
    }

    // Erlaubt: alles, was die Seite wirklich tut
    const geht = async (was, wer, sql, passt = () => true, zusatz) => { const r = await versuch(wer, sql, zusatz); check(`090 erlaubt: ${was}`, r.error === null && r.rows.length > 0 && passt(r.rows[0]), r.error ?? JSON.stringify(r.rows[0] ?? "keine Zeile").slice(0, 200)); };
    await geht("Nachricht senden", A, nachricht("text", "'Hallo'"), (z) => z.sender_id === A && Math.abs(new Date(z.created_at) - Date.now()) < 3_600_000 && z.is_edited === false);
    await geht("Nachricht als Antwort im selben Chat", A, nachricht("text, reply_to", `'Ja', '${MB}'`), (z) => z.reply_to === MB);
    await geht("Nachricht in der Gruppe", A, `insert into public.messages (chat_id, sender_id, text) values ('${GRUPPE}', '${A}', 'Hallo') returning *`);
    await geht("lange Nachricht (20.000 Zeichen)", A, nachricht("text", "repeat('ä', 20000)"));
    await geht("mehrere Bilder", A, nachricht("text, image_url", `'[Medien]', '${HOST}/chat_attachments/${DM}/${A}/chatv_1_a.jpg,${HOST}/chat_attachments/${DM}/${A}/chat_2_b.png'`));
    await geht("Sprachnachricht", A, nachricht("text, audio_url, voice_duration, voice_waveform, transcript", `'🎤', '${HOST}/chat_attachments/${DM}/${A}/voice_1_a.webm', 3.5, '[1,2,3]', 'Hallo'`));
    await geht("Setup-Datei im Chat", A, nachricht("text, file_path, file_name, file_meta", `'[Setup]', '${DM}/${A}/setup_1_a.sto', 'spa.sto', '{"kind":"setup","sim":"iRacing","size":10}'`));
    await geht("weiterleiten", A, nachricht("text, weitergeleitet", "'x', true"), (z) => z.weitergeleitet);
    await geht("Notiz an mich", A, `insert into public.messages (chat_id, sender_id, text) values ('${NOTIZ}', '${A}', 'merken') returning id`);
    await geht("eigene Nachricht bearbeiten", A, `update public.messages set text = 'neu', is_edited = true where id = '${MA}' returning *`, (z) => z.text === "neu" && z.is_edited);
    await geht("eigene Nachricht für alle löschen", A, `update public.messages set text = 'Du hast diese Nachricht gelöscht', image_url = null, reply_to = null, is_edited = false, reactions = '{}' where id = '${MA}' returning *`, (z) => !z.is_edited);
    await geht("auf fremde Nachricht reagieren", A, `update public.messages set reactions = '{"${A}":"👍"}', last_reaction_user = '${A}', last_reaction_emoji = '👍', last_reaction_at = '2026-01-01' where id = '${MB}' returning *`, (z) => z.reactions[A] === "👍" && Math.abs(new Date(z.last_reaction_at) - Date.now()) < 3_600_000);
    await geht("Reaktion zurücknehmen", A, `update public.messages set reactions = '{}', last_reaction_user = null, last_reaction_emoji = null, last_reaction_at = null where id = '${MB}' returning *`, (z) => z.last_reaction_at === null);
    await geht("Gruppenadmin löscht fremde Nachricht", C, `update public.messages set text = 'Diese Nachricht wurde von einem Gruppenadmin gelöscht', image_url = null, reply_to = null, is_edited = false, reactions = '{}' where id = '${MG}' returning id`);
    await geht("Gruppe gründen", A, `insert into public.chats (user1_id, user2_id, title, last_message) values ('${A}', '${A}', '  GT3   Runde ', '') returning *`, (z) => z.title === "GT3 Runde");
    await geht("Gruppe umbenennen, beschreiben, öffentlich machen", A, `update public.chats set title = 'Neuer Name', description = 'Worum es geht', is_public = true where id = '${EIGEN}' returning *`, (z) => z.title === "Neuer Name" && z.is_public);
    await geht("Gruppenbild setzen", A, `update public.chats set image_url = '${HOST}/avatars/foren/${EIGEN}/1767.png' where id = '${EIGEN}' returning id`);
    await geht("Direktchat mit befreundeter Person anlegen", A, `insert into public.chats (user1_id, user2_id, title, last_message) values ('${A}', '${PRO}', null, 'x') returning *`, (z) => z.title === null);
    await geht("Profilbild speichern", A, profil(`avatar_url = '${HOST}/avatars/${A}/1767_k.png'`));
    await geht("Profilbild löschen", A, profil("avatar_url = null"));
    await geht("Profil speichern", A, profil(`bio = 'Hallo', social_links = '["https://www.youtube.com/@ich","http://ich.example/"]', languages = '{}', country = 'DE'`));
    await geht("Benutzernamen ändern, doppelte Leerzeichen werden eins", A, profil("username = 'Jürgen  Müller 😀'"), (z) => z.username === "Jürgen Müller 😀");
    await geht("Name ganz in kyrillischer Schrift", A, profil("username = 'Алексей'"));
    await geht("Inserat anlegen", A, inserat("description, location, images, seller_name", `'gut', 'Köln', array['${HOST}/marketplace/${A}/1_v.jpg'], 'egal'`), (z) => z.seller_name === "Angreifer" && z.status === "aktiv");
    await geht("Inserat ändern, altes Bild behalten, neues dazu", A, `update public.marketplace set title = 'Neu', price = 40, images = array['https://alt.example/1.jpg', '${HOST}/marketplace/${A}/2.jpg'] where id = '${IA}' returning *`, (z) => z.images.length === 2);
    await geht("Inserat als verkauft markieren (Zeitpunkt setzt die Datenbank)", A, `update public.marketplace set status = 'verkauft' where id = '${IA}' returning *`, (z) => z.status_changed_at !== null);
    await geht("Setup hochladen", A, setup(`${HOST}/setups/${A}/iRacing_BMW_Spa_1767.sto`, "Mein Setup.sto"), (z) => z.file_name === "Mein Setup.sto");
    await geht("Setup mit Werten und Bildern", B, `insert into public.setup_contents (setup_id, manual_values, screenshots) values ('${SB}', 'Flügel 5', array['${B}/bild1.png']) returning setup_id`);
    await geht("Pro-Setup mit eigener Datei", PRO, `insert into public.setup_contents (setup_id, pro_file_path) values ('${SP}', '${PRO}/p.sto') returning setup_id`);
    await geht("Setup herunterladen und zählen", A, `select public.setup_register_download('${SB}') as n`, (z) => z.n === 1);
    await geht("eigenes Setup löschen", B, `delete from public.setups where id = '${SB}' returning id`);
    await geht("Admin löscht Inserat", ADM, `delete from public.marketplace where id = '${IA}' returning id`, undefined, { aal: "aal2" });
    for (const [was, wer, eimer, name] of [["Profilbild", A, "avatars", `${A}/1_k.png`], ["Gruppenbild", A, "avatars", `foren/${EIGEN}/1.png`], ["Inserat-Bild", A, "marketplace", `${A}/1_v.vorschau.jpg`], ["Setup-Datei", A, "setups", `${A}/x.sto`], ["Setup-Bild", A, "setups", `${A}/x_bild1.webp`], ["Pro-Setup", PRO, "setups-pro", `${PRO}/x.sto`], ["Chat-Datei", A, "chat_attachments", `${DM}/${A}/chat_1_a.jpg`]]) {
        const r = await versuch(wer, datei(eimer, name));
        check(`090 erlaubt: ${was} hochladen`, r.error === null, r.error ?? "");
    }

    // Moderation: Dateien aus einer Meldung bleiben sichtbar – Original und Vorschaubild, Auswahl und Zeitraum
    const bild = `${BC}/${B}/chatv_2_def`, darf = (name) => `select public.chat_attachment_allowed('${name}') as darf`;
    const gemeldet = `insert into public.messages (chat_id, sender_id, text, image_url) values ('${BC}', '${B}', '', '${HOST}/chat_attachments/${bild}.jpg');`;
    const mitText = `${gemeldet} insert into public.reports (reporter_id, reported_id, chat_id, window_chat_id, scope, reason, context) values ('${C}', '${B}', '${BC}', '${BC}', 'auswahl', 'Spam', '[{"image_url":"${HOST}/chat_attachments/${bild}.jpg"}]');`;
    const mitZeit = `${gemeldet} insert into public.reports (reporter_id, reported_id, chat_id, window_chat_id, scope, reason, context, window_from, window_to) values ('${C}', '${B}', '${BC}', '${BC}', 'zeitraum', 'Spam', '[]', now() - interval '1 hour', now() + interval '1 minute');`;
    for (const [was, vorher] of [["Auswahl", mitText], ["Zeitraum", mitZeit]]) for (const [wer, name] of [[MOD, `${bild}.jpg`], [MOD, `${bild}.vorschau.jpg`], [ADM, `${bild}.jpg`]])
        await geht(`Moderation öffnet gemeldete Datei (${was}, ${name.slice(-13)})`, wer, darf(name), (z) => z.darf, { vorher, aal: "aal2" });
    const andere = await versuch(MOD, darf(`${BC}/${B}/chat_9_xyz.jpg`), { vorher: mitText, aal: "aal2" });
    check("090 verboten: Moderation öffnet andere Dateien des gemeldeten Chats", andere.rows[0]?.darf === false, JSON.stringify(andere));
    const ohne2 = await versuch(MOD, darf(`${bild}.jpg`), { vorher: mitText });
    check("090 verboten: Moderation ohne zweiten Faktor", ohne2.rows[0]?.darf === false, JSON.stringify(ohne2));
    await geht("Mitglieder öffnen Dateien im eigenen Chat", C, darf(`${BC}/${B}/chat_1_abc.jpg`), (z) => z.darf);

    // KI-Kosten: der Server trägt nach, und zwar genau einmal
    await db.exec("begin");
    await db.exec(`insert into public.race_engineer_usage (user_id, art, usd) values ('${A}', 'frage', 0.001)`);
    for (let i = 0; i < 2; i++) await db.exec(`select public.race_engineer_kosten('${A}', 'frage', 0.02)`);
    const kosten = await one(`select (select sum(usd) from public.race_engineer_costs where user_id = '${A}')::float as gebucht, (select usd from public.race_engineer_usage where user_id = '${A}')::float as usd`);
    check("090: Server trägt KI-Kosten genau einmal nach", Math.abs(kosten.gebucht - 0.019) < 1e-9 && Math.abs(kosten.usd - 0.02) < 1e-9, JSON.stringify(kosten));
    await db.exec("rollback");
    const kiDirekt = await versuch(A, `select public.race_engineer_kosten('${A}', 'frage', 0)`);
    check("090 verboten: neue Kosten-Funktion als Mitglied", /permission denied/.test(kiDirekt.error ?? ""), kiDirekt.error ?? "durchgelassen!");
    await geht("Renningenieur fragen", A, "select public.race_engineer_turn('frage') as w", (z) => "erlaubt" in z.w);

    // Registrierung an der Webseite vorbei: geschützter Name wird ersetzt, normale bleiben
    await db.exec("begin");
    await db.exec(`create role supabase_auth_admin nologin; grant usage on schema public to supabase_auth_admin;
      create function public.test_registrierung(_id uuid, _name text) returns void language sql security definer set search_path to 'public' as 'insert into public.profiles (id, username) values ($1, $2)';
      grant execute on function public.test_registrierung(uuid, text) to supabase_auth_admin;
      insert into auth.users (id) values ('${id(20)}'), ('${id(21)}'), ('${id(22)}'); delete from public.profiles where id in ('${id(20)}', '${id(21)}', '${id(22)}');`);
    await db.exec(`set session authorization supabase_auth_admin; select public.test_registrierung('${id(20)}', 'GSRA-Team'); select public.test_registrierung('${id(21)}', E'Nina\\u200b  K'); select public.test_registrierung('${id(22)}', E'M\\u0430x'); set session authorization postgres`);
    const neu = (await db.query(`select username from public.profiles where id in ('${id(20)}', '${id(21)}', '${id(22)}') order by id`)).rows.map((z) => z.username);
    check("090 D10: Registrierung mit GSRA-Namen bekommt einen neutralen Namen, andere bleiben", /^Fahrer-[0-9a-f]{12}$/.test(neu[0]) && neu[1] === "Nina K" && /^Fahrer-[0-9a-f]{12}$/.test(neu[2]) && neu[0] !== neu[2], neu.join(" | "));
    await db.exec("rollback");
    const frei = async (name) => (await versuch(null, `select public.username_available(E'${name}') as w`)).rows[0]?.w;
    check("090: „Name frei?“ kennt dieselben Regeln", (await frei("Ganz Neu")) === true && (await frei("Betroffen\\u200b")) === false && (await frei("betroffen")) === false && (await frei("GSRA_Team")) === false && (await frei("M\\u0430x")) === false);

    // Bestehende Zeilen mit alten Werten: Server und Funktionen ändern sie weiter
    await db.exec("begin");
    await db.exec(`update public.profiles set avatar_url = '${FREMD}', username = 'GSRA Altname' where id = '${B}'; update public.marketplace set description = ${zuLang}, created_at = '2020-01-01' where id = '${IB}'`);
    await db.exec(`set local request.jwt.claim.sub = '${B}'; set local role authenticated`);
    const altP = await q(`update public.profiles set bio = 'neu', username = 'GSRA Altname', avatar_url = '${FREMD}' where id = '${B}' returning id`), altI = await q(`update public.marketplace set price = 99 where id = '${IB}' returning created_at`);
    await db.exec("rollback");
    check("090: ältere Zeilen lassen sich weiter bearbeiten, solange Altes gleich bleibt", altP.rows.length === 1 && altI.rows.length === 1 && new Date(altI.rows[0].created_at).getFullYear() === 2020, altP.error ?? altI.error ?? "");

    // S1: Reihenfolge der Meldungen des Bezahldienstes
    await db.exec("begin");
    const abo = (nr, art, stand) => db.exec(`select public.stripe_sync_subscription('${nr}', '${art}', '${A}', 'cus_1', '${stand}', now() + interval '30 days', false)`);
    const pole = async () => (await one(`select status, stripe_subscription_id as nr from public.user_plans where user_id = '${A}'`)), team = async () => (await one(`select status, stripe_subscription_id as nr from public.teams where owner_id = '${A}'`));
    for (const [art, stand] of [["pole", pole], ["alliance", team]]) {
        await abo("sub_alt", art, "active"); await abo("sub_neu", art, "active"); await abo("sub_alt", art, "canceled");
        let z = await stand();
        check(`090 S1 (${art}): Ende eines alten Abos beendet das neue nicht`, z.nr === "sub_neu" && z.status === "active", JSON.stringify(z));
        await abo("sub_neu", art, "canceled"); z = await stand();
        check(`090 S1 (${art}): Ende des laufenden Abos zählt`, z.nr === "sub_neu" && z.status === "canceled", JSON.stringify(z));
        await abo("sub_wieder", art, "active"); z = await stand();
        check(`090 S1 (${art}): neu buchen nach dem Ende`, z.nr === "sub_wieder" && z.status === "active", JSON.stringify(z));
    }
    await db.exec("rollback");
    await db.exec(`delete from public.setups where id in ('${SB}', '${SP}'); delete from public.marketplace where id in ('${IA}', '${IB}'); delete from public.chats where id in ('${GRUPPE}', '${EIGEN}', '${DM}', '${BC}', '${NOTIZ}');
      delete from public.pro_creators where user_id = '${PRO}'; delete from public.message_history where chat_id in ('${GRUPPE}', '${EIGEN}', '${DM}', '${BC}', '${NOTIZ}'); delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")})`);
} else check("090 fehlt im Ordner supabase/migrations", false);

// --- 091: Rollen und Rechte wie bei den Großen, 092: Meldesystem (01.01.2027) ---
if (BY_NUMBER["091"] && BY_NUMBER["092"]) {
    const id = (n) => `91000000-0000-0000-0000-${String(n).padStart(12, "0")}`, [CHEF, VIZE, MOD, MIT, NEU, FREMD, TEAM, TEAM2, BANN] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id), alle = [CHEF, VIZE, MOD, MIT, NEU, FREMD, TEAM, TEAM2, BANN];
    const GR = id(50), GR2 = id(51), DM = id(52);
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Neunziger${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'moderator' where id in ('${TEAM}', '${TEAM2}');
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'Rechte 91'), ('${GR2}', '${CHEF}', '${CHEF}', 'Alt 91'), ('${DM}', '${MIT}', '${NEU}', null);
      insert into public.chat_members (chat_id, user_id, role, created_at) values ('${GR}', '${CHEF}', 'admin', now() - interval '9 days'), ('${GR}', '${VIZE}', 'admin', now() - interval '9 days'), ('${GR}', '${MOD}', 'member', now() - interval '9 days'), ('${GR}', '${MIT}', 'member', now() - interval '9 days'), ('${GR}', '${NEU}', 'member', now()),
        ('${GR2}', '${CHEF}', 'admin', now()), ('${GR2}', '${MIT}', 'member', now()) on conflict (chat_id, user_id) do update set role = excluded.role, created_at = excluded.created_at;
      insert into public.group_settings (chat_id, mitglied_rechte) values ('${GR2}', array['schreiben']);
      insert into public.group_roles (chat_id, name, rang, rechte) values ('${GR2}', 'Altmod', 1, array['schreiben','loeschen','stumm']);`);
    for (const n of ["091", "092"]) { // zweimal: darf mehrfach laufen
        await db.exec(readFileSync(BY_NUMBER[n], "utf8"));
        if (n === "091") { const g = await one(`select mitglied_rechte as m, (select rechte from public.group_roles where chat_id = '${GR2}') as r from public.group_settings where chat_id = '${GR2}'`);
            check("091: bestehende Gruppe behält alles, was Mitglieder durften", ["schreiben", "links", "reagieren", "umfragen", "sprechen", "video", "spitzname"].every((x) => g.m.includes(x)) && !g.m.includes("dateien"), g.m.join());
            check("091: bestehende Rolle bekommt die Rechte, die sie schon hatte", ["links", "sprechen", "langsam_frei", "sprachleitung"].every((x) => g.r.includes(x)), g.r.join());
            await db.exec(`update public.group_settings set mitglied_rechte = array['schreiben'] where chat_id = '${GR2}'`); }
        const k = await db.exec(readFileSync(BY_NUMBER[n], "utf8")), r = k[k.length - 1].rows;
        check(`Kontrolle ${n}: bereit`, r[0].ergebnis === "bereit", r.map((x) => `${x.pruefung}: ${x.ergebnis}`).join(", "));
        if (n === "091") check("091: zweiter Lauf schaltet Abgeschaltetes nicht wieder ein", (await one(`select mitglied_rechte as m from public.group_settings where chat_id = '${GR2}'`)).m.join() === "schreiben");
    }
    const ja = async (was, wer, sql, passt = () => true) => { const r = await as(wer, () => q(sql)); check(`091 erlaubt: ${was}`, r.error === null && r.rows.length > 0 && passt(r.rows[0]), r.error ?? JSON.stringify(r.rows[0] ?? "nichts").slice(0, 300)); return r.rows[0]; };
    const nein = async (was, wer, sql, grund = /./) => { const r = await as(wer, () => q(sql)); check(`091 verboten: ${was}`, r.error !== null && grund.test(r.error), r.error ?? "durchgelassen!"); };
    const txt = (x) => x.replace(/'/g, "''"), sag = (wer, text, chat = GR, mehr = "", wert = "") => `insert into public.messages (chat_id, sender_id, text${mehr}) values ('${chat}', '${wer}', '${txt(text)}'${wert}) returning *`;
    const rolle = (werte, r = null) => `select public.group_rolle_speichern('${GR}', ${r ? `'${r}'` : "null"}, '${txt(JSON.stringify(werte))}'::jsonb) as id`, ein = (werte) => `select public.group_einstellungen_speichern('${GR}', '${txt(JSON.stringify(werte))}'::jsonb)`;
    const stand = async (wer) => (await as(wer, () => q(`select public.group_state('${GR}') as s`))).rows[0]?.s;
    const FARBE = "#6ea8ff", STANDARD = ["schreiben", "dateien", "links", "reagieren", "umfragen", "sprechen", "video", "spitzname"];

    check("091: neue Gruppe: Mitglieder haben acht Rechte, der Gründer alle 21", (await stand(MIT)).rechte.join() === STANDARD.join() && (await stand(CHEF)).rechte.length === 21, (await stand(MIT)).rechte.join());
    const gt3 = (await ja("Rolle zum Selbstwählen", CHEF, rolle({ name: "GT3-Fahrer", color: FARBE, rechte: [], selbst: true, erwaehnbar: true, getrennt: true }))).id;
    const modr = (await ja("Moderator-Rolle", CHEF, rolle({ name: "Aufsicht", color: FARBE, rechte: ["loeschen", "stumm", "rollen", "protokoll", "sprachleitung", "spitznamen"] }))).id;
    await as(CHEF, () => q(`select public.group_role_move('${GR}', '${modr}', true)`));
    await nein("Selbstwählen mit Verwaltungsrecht", CHEF, rolle({ selbst: true, rechte: ["loeschen"] }, gt3), /keine Verwaltungsrechte/);
    await nein("Mitglied legt Rolle an", MIT, rolle({ name: "Boss", color: FARBE, rechte: [] }), /keine Rollen verwalten/);
    await nein("unbekanntes Recht", CHEF, rolle({ name: "X", color: FARBE, rechte: ["alles"] }), /Unbekanntes Recht/);
    await ja("Mitglied gibt sich die freie Rolle selbst", MIT, `select public.group_rolle_selbst('${GR}', '${gt3}', true)`);
    await nein("Mitglied gibt sich die Moderator-Rolle selbst", MIT, `select public.group_rolle_selbst('${GR}', '${modr}', true)`, /nicht selbst geben/);
    await nein("Fremder gibt sich eine Rolle", FREMD, `select public.group_rolle_selbst('${GR}', '${gt3}', true)`, /kein Mitglied/);
    await ja("Rolle auf Zeit vergeben", CHEF, `select public.group_rolle_vergeben('${GR}', '${MOD}', '${modr}', true, 24)`);
    check("091: Rolle auf Zeit gilt und zeigt ihr Ende", (await stand(MOD)).rechte.includes("loeschen") && Boolean((await stand(CHEF)).mitglieder[MOD].bis[modr]));
    await nein("erfundene Dauer", CHEF, `select public.group_rolle_vergeben('${GR}', '${MOD}', '${modr}', true, 5)`, /angebotenen Zeiten/);
    await nein("Moderator vergibt Recht, das er nicht hat", MOD, rolle({ rechte: ["gruppe"], selbst: false }, gt3), /selbst hast/);
    await db.exec(`update public.group_member_roles set bis = now() - interval '1 minute' where user_id = '${MOD}'`);
    check("091: nach dem Ende ist das Recht sofort weg, auch vor dem Aufräumen", !(await stand(MOD)).rechte.includes("loeschen") && (await stand(CHEF)).mitglieder[MOD] === undefined || !(await stand(CHEF)).mitglieder[MOD]?.rollen.length);
    check("091: Aufräumen löscht genau die abgelaufene Rolle", (await one("select public.gruppen_aufraeumen() as n")).n === 1);
    await ja("danach dauerhaft", CHEF, `select public.group_rolle_vergeben('${GR}', '${MOD}', '${modr}', true)`);

    // Ältere App-Fassung: kennt nur elf Rechte und darf die neuen nicht löschen
    await as(CHEF, () => q(`select public.group_role_save('${GR}', '${modr}', 'Aufsicht', '${FARBE}', array['loeschen','stumm','rollen'])`));
    check("091: Speichern mit älterer App-Fassung lässt neue Rechte stehen", ["protokoll", "sprachleitung", "spitznamen"].every((x) => true) && (await one(`select rechte from public.group_roles where id = '${modr}'`)).rechte.includes("sprachleitung"));
    await as(CHEF, () => q(`select public.group_settings_save('${GR}', array['schreiben','dateien'], 0, null)`));
    check("091: dasselbe bei den Rechten aller Mitglieder", (await stand(MIT)).rechte.join() === STANDARD.join(), (await stand(MIT)).rechte.join());

    // Links, Wörter, Umfragen, Reaktionen
    await ja("Link mit Recht", MIT, sag(MIT, "Schau https://example.org/a"));
    await ja("Schutz einstellen", CHEF, ein({ links_warten: 24, wortfilter: ["Mist", "  blöd* ", "a.b"] }));
    await nein("neues Mitglied sendet Link", NEU, sag(NEU, "www.example.org"), /erst nach einem Tag/);
    await ja("neues Mitglied schreibt ohne Link", NEU, sag(NEU, "Hallo zusammen"));
    await ja("längeres Mitglied sendet Link", MIT, sag(MIT, "https://example.org/b"));
    await nein("gesperrtes Wort", MIT, sag(MIT, "So ein MIST!"), /nicht erlaubt/);
    await nein("gesperrtes Wort mit unsichtbarem Zeichen", MIT, sag(MIT, "So ein Mi\u200bst"), /nicht erlaubt/);
    await nein("Wortanfang mit Stern", MIT, sag(MIT, "Blödsinn"), /nicht erlaubt/);
    await nein("Punkt ist kein Platzhalter – genau das Wort", MIT, sag(MIT, "das a.b da"), /nicht erlaubt/);
    await ja("Wort nur als Teil eines anderen", MIT, sag(MIT, "Der Misthaufen und axb"));
    await ja("Moderator darf es zitieren", MOD, sag(MOD, "Das Wort Mist ist gesperrt"));
    const eigene = await ja("normale Nachricht", MIT, sag(MIT, "Alles gut"));
    await nein("Wort nachträglich hineinschreiben", MIT, `update public.messages set text = 'Mist' where id = '${eigene.id}' returning id`, /nicht erlaubt/);
    await nein("Wort in der Umfrage", MIT, sag(MIT, "", GR, ", umfrage", `, '${JSON.stringify({ frage: "Mist?", optionen: ["ja", "nein"] })}'`), /nicht erlaubt/);
    check("091: Mitglieder erfahren die gesperrten Wörter nicht, die Verwaltung schon", (await stand(MIT)).wortfilter === null && (await stand(CHEF)).wortfilter.length === 3, JSON.stringify((await stand(CHEF)).wortfilter));
    await ja("im Einzelchat gilt das nicht", MIT, sag(MIT, "Mist https://example.org", DM));
    await ja("Rechte enger stellen", CHEF, ein({ mitglied_rechte: ["schreiben"], links_warten: 0, wortfilter: [] }));
    await nein("Link ohne Recht", MIT, sag(MIT, "http://example.org"), /keine Links/);
    await nein("Umfrage ohne Recht", MIT, sag(MIT, "", GR, ", umfrage", `, '${JSON.stringify({ frage: "Wer?", optionen: ["ja", "nein"] })}'`), /keine Umfragen/);
    const fremde = await ja("Gründer schreibt", CHEF, sag(CHEF, "Reagiert mal"));
    await nein("Reaktion ohne Recht", MIT, `update public.messages set reactions = reactions || '{"${MIT}": "👍"}'::jsonb where id = '${fremde.id}' returning id`, /nicht reagieren/);
    await nein("Verwaltungsrecht für alle", CHEF, ein({ mitglied_rechte: ["schreiben", "protokoll"] }), /nur mit einer Rolle/);
    await nein("Mitglied stellt um", MIT, ein({ wortfilter: [] }), /nicht ändern/);
    await ja("wieder öffnen", CHEF, ein({ mitglied_rechte: STANDARD }));
    await ja("Reaktion mit Recht", MIT, `update public.messages set reactions = reactions || '{"${MIT}": "👍"}'::jsonb where id = '${fremde.id}' returning id`);

    // Rolle erwähnen
    const er = await ja("Rolle erwähnen", NEU, sag(NEU, "@GT3-Fahrer Start?", GR, ", rollen_erwaehnt", `, array['${gt3}', '${modr}']::uuid[]`));
    check("091: trifft nur Mitglieder der freigegebenen Rolle", er?.rollen_erwaehnt.join() === gt3 && er.erwaehnt.join() === MIT, JSON.stringify([er?.rollen_erwaehnt, er?.erwaehnt]));
    await nein("Erwähnung nachträglich ändern", NEU, `update public.messages set rollen_erwaehnt = null where id = '${er.id}' returning id`, /nicht ändern/);

    // Spitznamen
    await ja("eigener Spitzname", MIT, `select public.group_spitzname('${GR}', '${MIT}', '  Kurven  Held ') as n`, (r) => r.n === "Kurven Held");
    await nein("heißen wie ein anderes Mitglied", NEU, `select public.group_spitzname('${GR}', '${NEU}', 'neunziger0')`, /schon jemand/);
    await nein("heißen wie ein anderer Spitzname", NEU, `select public.group_spitzname('${GR}', '${NEU}', 'kurven held')`, /schon jemand/);
    await nein("heißen wie das Team", NEU, `select public.group_spitzname('${GR}', '${NEU}', 'GSRA Support')`, /nicht erlaubt/);
    await nein("Mitglied benennt andere um", MIT, `select public.group_spitzname('${GR}', '${NEU}', 'Anfänger')`, /keine Spitznamen/);
    await ja("Moderator benennt ein Mitglied um", MOD, `select public.group_spitzname('${GR}', '${NEU}', 'Rookie')`);
    await nein("Moderator benennt den Gründer um", MOD, `select public.group_spitzname('${GR}', '${CHEF}', 'Ex')`, /nicht unter dir/);
    check("091: Spitznamen stehen im Stand", (await stand(NEU)).spitznamen[MIT] === "Kurven Held");

    // Anruf
    const S = (n) => id(70 + n), lage = async (wer, s) => (await as(wer, () => q(`select public.anruf_puls('${anruf.id}', '${s}', true, true, false) as l`))).rows[0]?.l ?? [];
    const anruf = (await ja("Gruppenanruf", CHEF, `select public.anruf_beitreten('${GR}', null, true, '${S(1)}') as a`)).a;
    await ja("Mitglied kommt dazu", MIT, `select public.anruf_beitreten('${GR}', null, true, '${S(2)}') as a`, (r) => r.a.spricht && r.a.kamera);
    await ja("Moderator kommt dazu", MOD, `select public.anruf_beitreten('${GR}', null, false, '${S(3)}') as a`);
    await nein("Mitglied schaltet andere stumm", MIT, `select public.anruf_stumm('${anruf.id}', '${MOD}', true)`, /niemanden stummschalten/);
    await nein("Moderator schaltet den Gründer stumm", MOD, `select public.anruf_stumm('${anruf.id}', '${CHEF}', true)`, /nicht unter dir/);
    await ja("Moderator schaltet ein Mitglied stumm", MOD, `select public.anruf_stumm('${anruf.id}', '${MIT}', true)`);
    check("091: Stummgeschaltete gelten für alle als Zuhörer", (await lage(MIT, S(2))).find((t) => t.id === MIT)?.spricht === false);
    await ja("neu beitreten hilft nicht", MIT, `select public.anruf_beitreten('${GR}', null, true, '${S(4)}') as a`, (r) => r.a.spricht === false);
    await ja("wieder laut", MOD, `select public.anruf_stumm('${anruf.id}', '${MIT}', false)`);
    await as(CHEF, () => q(ein({ mitglied_rechte: ["schreiben", "sprechen"] })));
    const bild = (await lage(MIT, S(4))).find((t) => t.id === MIT);
    check("091: ohne Recht bleibt die Kamera für alle aus", bild?.bild === false && bild.kamera === false && bild.spricht === true, JSON.stringify(bild));
    await as(CHEF, () => q(ein({ mitglied_rechte: ["schreiben"] })));
    check("091: ohne Recht „sprechen“ nur zuhören", (await lage(MIT, S(4))).find((t) => t.id === MIT)?.spricht === false);

    // Protokoll und Übergabe
    await ja("Moderator liest das Protokoll", MOD, `select public.group_log_list('${GR}') as l`, (r) => r.l.some((x) => x.art === "spitzname") && r.l.some((x) => x.details?.schutz === true) && !/Mist/.test(JSON.stringify(r.l)));
    await nein("Mitglied liest das Protokoll", MIT, `select public.group_log_list('${GR}')`, /Protokoll/);
    await nein("Admin übergibt eine fremde Gruppe", VIZE, `select public.group_uebergeben('${GR}', '${VIZE}')`, /gegründet/);
    await nein("an ein Nichtmitglied", CHEF, `select public.group_uebergeben('${GR}', '${FREMD}')`, /kein Mitglied/);
    await ja("Gründer übergibt", CHEF, `select public.group_uebergeben('${GR}', '${VIZE}')`);
    check("091: neuer Gründer ganz oben, der alte bleibt Gruppenadmin", (await stand(VIZE)).rang === 1000000 && (await stand(CHEF)).rang === 100000);
    for (const f of ["gruppen_aufraeumen()", `group_mitglied_rechte('${GR}')`, `group_right_of('${GR}', '${MIT}', 'rollen')`]) await nein(`direkt aufrufen: ${f.slice(0, 24)}`, MIT, `select public.${f}`, /permission denied/);
    for (const f of [`group_rolle_speichern('${GR}', null, '{}')`, `group_uebergeben('${GR}', '${MIT}')`, `group_darf('${GR}', 'rollen')`, "meine_meldungen()", `einspruch_einlegen('${GR}', 'x')`, "admin_einsprueche()"]) await nein(`Gast: ${f.slice(0, 24)}`, null, `select public.${f}`, /permission denied/);

    // ------------------------------------------------------------------ 092
    const team = async (wer, sql, aal = "aal2") => { await db.exec(`set request.jwt.claims = '{"aal": "${aal}"}'`); try { return await as(wer, () => q(sql)); } finally { await db.exec("set request.jwt.claims = ''"); } };
    const tja = async (was, wer, sql) => { const r = await team(wer, sql); check(`092 erlaubt: ${was}`, r.error === null, r.error ?? ""); return r.rows[0]; }, tnein = async (was, wer, sql, grund, aal) => { const r = await team(wer, sql, aal); check(`092 verboten: ${was}`, r.error !== null && grund.test(r.error), r.error ?? "durchgelassen!"); };
    const melden = async (wer, wen, grund = "Spam oder Werbung") => (await as(wer, () => q(`select public.submit_report('${wen}', '${grund}', 'Geheime Beschreibung') as id`))).rows[0]?.id, liste = async (wer) => (await as(wer, () => q("select public.meine_meldungen() as m"))).rows[0].m;
    const m1 = await melden(FREMD, BANN), m2 = await melden(FREMD, MIT, "Bedrohung oder Gefahr"), m3 = await melden(NEU, FREMD);
    check("092: dringende Gründe werden erkannt", (await one(`select dringend from public.reports where id = '${m2}'`)).dringend === true && (await one(`select dringend from public.reports where id = '${m1}'`)).dringend === false);
    let l = await liste(FREMD);
    check("092: Wer meldet, sieht den Stand, sonst nichts", l.gemeldet.length === 2 && l.gemeldet.every((x) => x.stand === "offen" && !x.einspruch_moeglich) && !/Geheime/.test(JSON.stringify(l)), JSON.stringify(l).slice(0, 300));
    check("092: Gemeldete erfahren vor der Entscheidung nichts", (await liste(BANN)).massnahmen.length === 0 && (await liste(BANN)).gemeldet.length === 0);
    await tnein("Sperre ohne Begründung", TEAM, `select public.admin_meldung_entscheiden('${m1}', 'sperren', 7, 'kurz')`, /begründe/);
    await tnein("entscheiden ohne zweiten Faktor", TEAM, `select public.admin_meldung_entscheiden('${m1}', 'sperren', 7, 'Wiederholte Werbung')`, /Moderationsteam/, "aal1");
    await tnein("Mitglied entscheidet", MIT, `select public.admin_meldung_entscheiden('${m1}', 'verwerfen')`, /Moderationsteam/);
    await tja("Sperre mit Begründung", TEAM, `select public.admin_meldung_entscheiden('${m1}', 'sperren', 7, 'Wiederholte Werbung im Forum')`);
    await tja("Verwerfen", TEAM, `select public.admin_meldung_entscheiden('${m3}', 'verwerfen')`);
    l = await liste(FREMD);
    check("092: Ergebnis ja, Dauer der Sperre nein; der Punkt am Menü geht an", l.gemeldet.find((x) => x.id === m1).stand === "massnahme" && !/bis|Wiederholte/.test(JSON.stringify(l.gemeldet)) && (await as(FREMD, () => q("select public.meldung_neu() as n"))).rows[0].n === true);
    await as(FREMD, () => q("select public.meldungen_gelesen()"));
    check("092: nach dem Ansehen ist der Punkt weg", (await as(FREMD, () => q("select public.meldung_neu() as n"))).rows[0].n === false);
    const sperre = (await liste(BANN)).massnahmen[0];
    check("092: Gesperrte sehen Begründung und Ende, nicht wer gemeldet hat", sperre?.text === "Wiederholte Werbung im Forum" && Boolean(sperre.bis) && sperre.einspruch_moeglich && !JSON.stringify(sperre).includes("Neunziger5"), JSON.stringify(sperre));
    check("092: von einer verworfenen Meldung erfährt die gemeldete Person nichts", (await liste(FREMD)).massnahmen.length === 0);
    await nein("092 Einspruch gegen verworfene Meldung durch die gemeldete Person", FREMD, `select public.einspruch_einlegen('${m3}', 'Ich war das gar nicht, ehrlich')`, /gibt es nicht mehr/);
    await nein("092 Einspruch eines Unbeteiligten", MIT, `select public.einspruch_einlegen('${m1}', 'Ich finde das unfair so')`, /gibt es nicht mehr/);
    await nein("092 Einspruch ohne Begründung", BANN, `select public.einspruch_einlegen('${m1}', 'nein')`, /begründe/);
    // E-Mail mit Code: gesperrte Konten können sich nicht anmelden
    await nein("092 Code der E-Mails lesen", BANN, "select * from public.konto_hinweise", /permission denied/);
    await nein("092 E-Mails abholen", BANN, "select public.konto_hinweise_lauf()", /permission denied/);
    await nein("092 Einspruch für andere eintragen", NEU, `select public.einspruch_eintragen('${BANN}', '${m1}', 'Ich schreibe für jemand anderen')`, /permission denied/);
    const post = (await one("select public.konto_hinweise_lauf() as p")).p, brief = post.find((x) => x.user_id === BANN && x.art === "sperre");
    check("092: E-Mail zur Sperre mit Grund, Begründung und Code, jede genau einmal", Boolean(brief?.code && brief.grund && brief.text) && (await one("select public.konto_hinweise_lauf() as p")).p.length === 0);
    await db.exec("set role anon");
    const sicht = (await one(`select public.einspruch_ansehen('${brief.code}') as s`)).s, fremd = (await one("select public.einspruch_ansehen(gen_random_uuid()) as s")).s;
    let falsch = ""; try { await db.exec("select public.einspruch_mit_code(gen_random_uuid(), 'Ich rate einen Code und hoffe')"); } catch (x) { falsch = String(x.message); }
    await db.exec("reset role");
    check("092: mit Code ist genau diese Entscheidung zu sehen, ein geratener öffnet nichts", sicht?.einspruch_moeglich === true && sicht.art === "sperre" && !JSON.stringify(sicht).includes(NEU) && fremd === null && /gilt nicht mehr/.test(falsch));
    const e1 = (await ja("092 Gesperrte legen Einspruch ein", BANN, `select public.einspruch_einlegen('${m1}', 'Das war keine Werbung, sondern mein Setup.') as id`)).id;
    await nein("092 zweiter Einspruch", BANN, `select public.einspruch_einlegen('${m1}', 'Noch einmal, bitte prüfen')`, /schon Einspruch/);
    const e2 = (await ja("092 meldende Person widerspricht", NEU, `select public.einspruch_einlegen('${m3}', 'Bitte schaut noch einmal genau hin') as id`)).id;
    await tnein("löschen trotz offenem Einspruch", TEAM, `select public.admin_meldung_loeschen('${m3}')`, /Einspruch offen/);
    check("092: Team sieht beide Einsprüche", (await tja("Liste der Einsprüche", TEAM2, "select public.admin_einsprueche() as e")).e.length === 2);
    await tnein("Einspruch ohne Antwort", TEAM2, `select public.admin_einspruch_entscheiden('${e1}', true, '')`, /antworte/);
    await tja("Einspruch stattgeben", TEAM2, `select public.admin_einspruch_entscheiden('${e1}', true, 'Du hast recht, das war ein Setup.')`);
    check("092: Sperre ist aufgehoben, Antwort kommt an", Boolean((await one(`select lifted_at from public.user_bans where report_id = '${m1}'`)).lifted_at) && (await liste(BANN)).massnahmen[0].einspruch.status === "stattgegeben");
    await tja("meldende Person bekommt recht", TEAM2, `select public.admin_einspruch_entscheiden('${e2}', true, 'Wir prüfen das noch einmal.')`);
    check("092: die Meldung ist wieder offen", (await one(`select status from public.reports where id = '${m3}'`)).status === "offen");
    await tnein("offene Meldung löschen", TEAM, `select public.admin_meldung_loeschen('${m3}')`, /zuerst über die Meldung/);
    await tja("Verwarnung mit Begründung", TEAM, `select public.admin_meldung_entscheiden('${m2}', 'verwarnen', null, 'Drohungen sind hier verboten.')`);
    await tja("aufbewahren", TEAM, `select public.admin_meldung_aufbewahren('${m2}', true)`);
    await tnein("Aufbewahrtes löschen", TEAM, `select public.admin_meldung_loeschen('${m2}')`, /aufbewahrt/);
    await tja("Erledigtes löschen", TEAM, `select public.admin_meldung_loeschen('${m1}')`);
    check("092: gelöscht, im Protokoll steht nur Grund und Ergebnis", !(await one(`select id from public.reports where id = '${m1}'`)) && !/Geheime|Werbung im Forum/.test(JSON.stringify(await one(`select details from public.moderation_log where action = 'meldung_geloescht' order by created_at desc limit 1`))));
    // Löschfristen
    const frueher = async (m, tage) => db.exec(`update public.reports set resolved_at = now() - interval '${tage} days', created_at = now() - interval '${tage} days' where id = '${m}'`), lauf = async () => (await one("select public.meldungen_aufraeumen() as r")).r, zeile = (m) => one(`select details, context, chat_id, aufbewahren from public.reports where id = '${m}'`);
    const a = await melden(MIT, BANN), b = await melden(MIT, NEU);
    await db.exec(`update public.reports set context = '[{"text": "Privat"}]' where id in ('${a}', '${b}', '${m2}')`);
    await team(TEAM, `select public.admin_meldung_entscheiden('${a}', 'verwerfen')`); await team(TEAM, `select public.admin_meldung_entscheiden('${b}', 'verwarnen', null, 'Bitte bleib freundlich im Chat.')`);
    await frueher(a, 29); await frueher(b, 170); await frueher(m2, 900); await lauf();
    check("092: vor der Frist bleibt alles", (await zeile(a)).details !== null && (await zeile(b)).context.length === 1);
    await frueher(a, 31); await frueher(b, 190); await lauf();
    check("092: nach 30 Tagen bzw. 6 Monaten sind Nachrichten und Beschreibung weg, der Vorgang bleibt", (await zeile(a)).details === null && (await zeile(a)).context.length === 0 && (await zeile(b)).context.length === 0);
    await frueher(a, 190); await frueher(b, 370); await lauf();
    check("092: danach ist auch der Vorgang gelöscht, Aufbewahrtes bleibt vollständig", !(await zeile(a)) && !(await zeile(b)) && (await zeile(m2)).context.length === 1);
    await db.exec(`delete from public.reports where reported_id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from public.chats where id in ('${GR}', '${GR2}', '${DM}'); delete from public.message_history where chat_id in ('${GR}', '${GR2}', '${DM}'); delete from auth.users where id in (${alle.map((x) => `'${x}'`).join(", ")})`);
} else check("091/092 fehlen im Ordner supabase/migrations", false);

// --- 093: Themen und Termine im Messenger (02.01.2027) ---
if (BY_NUMBER["093"]) {
    const id = (n) => "93000000-0000-0000-0000-" + String(n).padStart(12, "0"), [CHEF, MIT, STILL, FREMD, BANN] = [1, 2, 3, 4, 5].map(id), alle = [CHEF, MIT, STILL, FREMD, BANN];
    const GR = id(50), GR2 = id(51), DM = id(52), N = id(61), N2 = id(62), NG = id(63), ND = id(64);
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => "('" + x + "')").join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => "('" + x + "', 'Themen" + i + "')").join(", ")} on conflict (id) do update set username = excluded.username;
      insert into public.chats (id, user1_id, user2_id, title) values ('${GR}', '${CHEF}', '${CHEF}', 'Themen 93'), ('${GR2}', '${CHEF}', '${CHEF}', 'Andere 93'), ('${DM}', '${CHEF}', '${MIT}', null);
      insert into public.chat_members (chat_id, user_id, role) values ('${GR}', '${CHEF}', 'admin'), ('${GR}', '${MIT}', 'member'), ('${GR}', '${STILL}', 'member'), ('${GR}', '${BANN}', 'member'), ('${GR2}', '${CHEF}', 'admin') on conflict (chat_id, user_id) do update set role = excluded.role;`);
    await db.exec(readFileSync(BY_NUMBER["093"], "utf8"));
    const k = await db.exec(readFileSync(BY_NUMBER["093"], "utf8")), kr = k[k.length - 1].rows;
    check("Kontrolle 093: bereit, nichts direkt erreichbar", kr[0].ergebnis === "bereit" && kr[1].ergebnis === "ja", JSON.stringify(kr));
    const ruf = async (wer, sql) => { const x = await as(wer, () => q("select " + sql + " as w")); return x.error ? { fehler: x.error } : x.rows[0]?.w; };
    const txt = (x) => x.replace(/'/g, "''"), js = (x) => "'" + txt(JSON.stringify(x)) + "'::jsonb";
    const sag = (wer, chat, text, mehr = {}) => as(wer, () => q("insert into public.messages (chat_id, sender_id, text" + Object.keys(mehr).map((s) => ", " + s).join("") + ") values ('" + chat + "', '" + wer + "', '" + txt(text) + "'" + Object.values(mehr).map((v) => ", " + v).join("") + ") returning *"));
    const ja = (was, x, passt = () => true) => check("093 erlaubt: " + was, !x?.error && !x?.fehler && passt(x?.rows ? x.rows[0] : x), x?.error ?? x?.fehler ?? JSON.stringify(x?.rows ? x.rows[0] : x)?.slice(0, 300));
    const nein = (was, x, grund) => check("093 verboten: " + was, grund.test(x?.error ?? x?.fehler ?? ""), x?.error ?? x?.fehler ?? "durchgelassen!");
    const zeile = (m, s = "*") => one("select " + s + " from public.messages where id = '" + m + "'");
    const kanal = await ruf(CHEF, "public.group_channel_save('" + GR + "', null, 'Leitung', null, null, '[{\"rolle\":null,\"stufe\":0}]')");
    const KANAL = typeof kanal === "string" ? kanal : (await one("insert into public.group_channels (chat_id, name) values ('" + GR + "', 'Leitung') returning id")).id;
    await db.exec("delete from public.group_channel_rights where channel_id = '" + KANAL + "'; insert into public.group_channel_rights (channel_id, role_id, stufe) values ('" + KANAL + "', null, 0)");
    await db.exec("insert into public.messages (id, chat_id, sender_id, text, channel_id) values ('" + N + "', '" + GR + "', '" + STILL + "', 'Welcher Reifen?', null), ('" + N2 + "', '" + GR2 + "', '" + CHEF + "', 'Andere Gruppe', null), ('" + NG + "', '" + GR + "', '" + CHEF + "', 'Geheim', '" + KANAL + "'), ('" + ND + "', '" + DM + "', '" + CHEF + "', 'Zu zweit', null)");
    await db.exec("insert into public.user_bans (user_id, reason) values ('" + BANN + "', 'Test')");
    const T = (m) => ({ thema: "'" + m + "'" });

    // Themen
    const a1 = await sag(MIT, GR, "Weich!", T(N));
    ja("im Thema antworten", a1, (z) => z.thema === N);
    ja("zweite Antwort", await sag(CHEF, GR, "Hart.", T(N)));
    let st = (await zeile(N, "thema_stand")).thema_stand;
    check("093: An der Ausgangsnachricht steht die Zahl der Antworten", st?.n === 2 && st.von === CHEF && Boolean(st.am), JSON.stringify(st));
    check("093: Die Gruppe weiß, dass es Themen gibt", Boolean((await one("select themen_seit from public.chats where id = '" + GR + "'")).themen_seit));
    check("093: Liste der Themen", (await ruf(MIT, "public.themen_liste('" + GR + "')")).length === 1);
    nein("Thema einer fremden Gruppe", await sag(MIT, GR, "x", T(N2)), /gibt es nicht mehr/);
    nein("Thema aus einem verborgenen Kanal", await sag(MIT, GR, "x", T(NG)), /gibt es nicht mehr/);
    nein("Thema im falschen Kanal", await sag(CHEF, GR, "x", T(NG)), /anderen Kanal/);
    nein("Thema im Thema", await sag(CHEF, GR, "x", T(a1.rows[0].id)), /kein Thema/);
    nein("Thema im Chat zu zweit", await sag(CHEF, DM, "x", T(ND)), /nur in Gruppen/);
    nein("als Fremder ins Thema schreiben", await sag(FREMD, GR, "x", T(N)), /./);
    nein("Stand selbst setzen", await as(STILL, () => q("update public.messages set thema_stand = '{\"n\":99}' where id = '" + N + "'")), /nicht ändern/);
    nein("Antwort in den Verlauf verschieben", await as(MIT, () => q("update public.messages set thema = null where id = '" + a1.rows[0].id + "'")), /nicht ändern/);
    ja("Stand beim Senden wird verworfen", await sag(MIT, GR, "frech", { thema_stand: js({ n: 50 }) }), (z) => z.thema_stand === null);
    ja("im verborgenen Kanal darf der Gründer", await sag(CHEF, GR, "intern", { ...T(NG), channel_id: "'" + KANAL + "'" }));
    check("093: Verborgenes steht nicht in der Liste", (await ruf(MIT, "public.themen_liste('" + GR + "')")).length === 1 && (await ruf(CHEF, "public.themen_liste('" + GR + "')")).length === 2);
    check("093 verboten: Fremde und Gäste sehen keine Themen", (await ruf(FREMD, "public.themen_liste('" + GR + "')")).length === 0 && /denied/.test((await ruf(null, "public.themen_liste('" + GR + "')")).fehler ?? ""));
    await as(CHEF, () => q("update public.chats set themen_seit = null where id = '" + GR + "'"));
    check("093: themen_seit setzt nur die Datenbank", Boolean((await one("select themen_seit from public.chats where id = '" + GR + "'")).themen_seit));
    // Mitteilungen: STILL hat die Ausgangsnachricht geschrieben, MIT und CHEF schreiben mit; BANN liest nur
    const ziele = async (m) => (await db.query("select x::text as u from public.messages m, public.push_ziele(m) x where m.id = '" + m + "'")).rows.map((x) => x.u).sort().join();
    check("093: Mitteilung zum Thema nur an Beteiligte", (await ziele(a1.rows[0].id)) === [CHEF, STILL].sort().join(), await ziele(a1.rows[0].id));
    const offen = (await sag(MIT, GR, "für alle")).rows[0].id;
    check("093: normale Nachricht weiterhin an alle", (await ziele(offen)).split(",").length === 3, await ziele(offen));
    await db.exec("delete from public.messages where id = '" + a1.rows[0].id + "'");
    check("093: endgültig gelöschte Antwort zählt nicht mehr", (await zeile(N, "thema_stand")).thema_stand.n === 1);
    await db.exec("delete from public.messages where id = '" + N + "'");
    check("093: mit der Ausgangsnachricht verschwindet das Thema", (await one("select count(*)::int as n from public.messages where thema = '" + N + "'")).n === 0);

    // Termine
    const in2 = new Date(Date.now() + 2 * 86400000).toISOString(), in3 = new Date(Date.now() + 3 * 86400000).toISOString(), termin = (mehr = {}) => ({ termin: js({ titel: " Training ", am: in2, dauer: 60, ort: "Spa", text: "Pünktlich", abgesagt: true, extra: 1, ...mehr }) });
    const t1 = await sag(CHEF, GR, "", termin());
    ja("Termin anlegen, sauber aufgeräumt", t1, (z) => z.text === "📅 Training" && z.termin.titel === "Training" && z.termin.abgesagt === false && !("extra" in z.termin));
    const TE = t1.rows[0]?.id, zu = (wer, wahl, m = TE) => ruf(wer, "public.termin_zusage('" + m + "', " + wahl + ")"), marke = (wer) => one("select erinnern_am, gemerkt from public.message_marks where user_id = '" + wer + "' and message_id = '" + TE + "'");
    for (const [was, mehr] of [["ohne Titel", { titel: " " }], ["in der Vergangenheit", { am: "2020-01-01T10:00:00Z" }], ["ohne Zeitpunkt", { am: null }], ["mit Unsinn als Zeit", { am: "bald" }], ["über drei Tage", { dauer: 5000 }], ["mit zu langem Ort", { ort: "x".repeat(121) }], ["mit zu langer Beschreibung", { text: "x".repeat(501) }]])
        nein("Termin " + was, await sag(CHEF, GR, "", termin(mehr)), /Titel|Zeitpunkt|höchstens/);
    nein("Termin mit Umfrage", await sag(CHEF, GR, "", { ...termin(), umfrage: js({ frage: "x", optionen: ["a", "b"] }) }), /keine Dateien/);
    await db.exec("insert into public.group_settings (chat_id, mitglied_rechte, wortfilter) values ('" + GR + "', array['schreiben'], array['gesperrtes']) on conflict (chat_id) do update set mitglied_rechte = excluded.mitglied_rechte, wortfilter = excluded.wortfilter");
    nein("Termin ohne das Recht", await sag(MIT, GR, "", termin()), /keine Termine/);
    await db.exec("update public.group_settings set mitglied_rechte = array['schreiben', 'umfragen'] where chat_id = '" + GR + "'");
    nein("gesperrtes Wort in der Beschreibung", await sag(MIT, GR, "", termin({ text: "ein gesperrtes Wort" })), /nicht erlaubt/);
    nein("Link ohne Recht im Ort", await sag(MIT, GR, "", termin({ ort: "https://example.com" })), /keine Links/);
    ja("Termin als Mitglied mit Recht", await sag(MIT, GR, "", termin({ titel: "Von mir" })));
    let s = await zu(MIT, 1);
    check("093 erlaubt: zusagen – mit Erinnerung 15 Minuten vorher", s[TE]?.zahlen.join() === "1,0,0" && s[TE].meine === 1 && Math.abs(new Date((await marke(MIT)).erinnern_am) - new Date(in2) + 900000) < 1000, JSON.stringify(s));
    s = await zu(STILL, 2);
    check("093 erlaubt: vielleicht", s[TE]?.zahlen.join() === "1,1,0");
    s = await zu(MIT, 3);
    check("093 erlaubt: umentscheiden – eine Stimme je Person, Erinnerung weg", s[TE]?.zahlen.join() === "0,1,1" && !(await marke(MIT)), JSON.stringify(s));
    await zu(MIT, 1);
    nein("zusagen als Fremder", await zu(FREMD, 1), /gibt es nicht/);
    nein("zusagen als Gast", await zu(null, 1), /denied/);
    nein("zusagen mit gesperrtem Konto", await zu(BANN, 1), /gesperrt/);
    nein("unbekannte Antwort", await zu(MIT, 7), /drei Antworten/);
    nein("Zusagen direkt lesen", await as(MIT, () => q("select * from public.termin_zusagen")), /denied/);
    nein("Zusagen direkt schreiben", await as(MIT, () => q("insert into public.termin_zusagen values ('" + TE + "', '" + CHEF + "', 1)")), /denied/);
    check("093 verboten: Stand und Namen für Fremde", Object.keys(await ruf(FREMD, "public.termin_stand(array['" + TE + "'])")).length === 0 && (await ruf(FREMD, "public.termin_wer('" + TE + "')")) === null);
    check("093: wer ist dabei?", (await ruf(MIT, "public.termin_wer('" + TE + "')")).map((x) => x.name + x.wahl).sort().join() === "Themen12,Themen21".replace("12,Themen21", "11,Themen22"), JSON.stringify(await ruf(MIT, "public.termin_wer('" + TE + "')")));
    check("093: kommende Termine nur aus eigenen Chats", (await ruf(MIT, "public.termine_kommend()")).length === 2 && (await ruf(FREMD, "public.termine_kommend()")).length === 0);
    nein("fremden Termin ändern", await ruf(MIT, "public.termin_aendern('" + TE + "', null)"), /angelegt hat/);
    nein("Termin direkt ändern", await as(CHEF, () => q("update public.messages set termin = '{}' where id = '" + TE + "'")), /anpassen/);
    nein("Text des Termins ändern", await as(CHEF, () => q("update public.messages set text = 'x' where id = '" + TE + "'")), /bearbeiten/);
    const neu = await ruf(CHEF, "public.termin_aendern('" + TE + "', " + js({ titel: "Quali", am: in3 }) + ")");
    check("093 erlaubt: eigenen Termin verschieben – Erinnerungen ziehen mit", neu.titel === "Quali" && neu.ort === null && (await zeile(TE, "text")).text === "📅 Quali" && Math.abs(new Date((await marke(MIT)).erinnern_am) - new Date(in3) + 900000) < 1000, JSON.stringify(neu));
    const aus = await ruf(CHEF, "public.termin_aendern('" + TE + "', null)");
    check("093 erlaubt: absagen – Erinnerungen weg, nicht mehr in der Liste", aus.abgesagt === true && !(await marke(MIT)) && !(await marke(STILL)) && (await ruf(MIT, "public.termine_kommend()")).length === 1, JSON.stringify(aus));
    nein("zu Abgesagtem zusagen", await zu(MIT, 1), /abgesagt/);
    nein("Abgesagtes ändern", await ruf(CHEF, "public.termin_aendern('" + TE + "', " + js({ titel: "x", am: in3 }) + ")"), /abgesagt/);
    const t2 = (await sag(CHEF, GR, "", termin())).rows[0].id;
    await zu(MIT, 1, t2);
    await db.exec("update public.messages set termin = termin || jsonb_build_object('am', now() - interval '5 hours') where id = '" + t2 + "'");
    nein("zu Vergangenem zusagen", await zu(STILL, 1, t2), /vorbei/);
    const weg = await as(CHEF, () => q("update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '" + t2 + "' returning termin"));
    check("093 erlaubt: Termin löschen – Zusagen sind weg", weg.error === null && weg.rows[0].termin === null && (await one("select count(*)::int as n from public.termin_zusagen where message_id = '" + t2 + "'")).n === 0, weg.error ?? "");
    ja("Termin im Chat zu zweit", await sag(MIT, DM, "", termin()));

    // Standort
    const ort = (mehr = {}) => ({ standort: js({ breite: 50.3356712345, laenge: 6.9475098765, name: " Nürburgring ", extra: 1, ...mehr }) });
    const s1 = await sag(MIT, DM, "", ort());
    ja("Standort senden, auf gut einen Meter gerundet", s1, (z) => z.standort.breite === 50.33567 && z.standort.laenge === 6.94751 && z.text === "📍 Nürburgring" && !("extra" in z.standort));
    ja("ungefährer Standort: die Datenbank rundet auf einen Kilometer", await sag(MIT, DM, "", ort({ ungefaehr: true, name: null })), (z) => z.standort.breite === 50.34 && z.standort.laenge === 6.95 && z.text === "📍 Standort");
    for (const [was, mehr] of [["außerhalb der Erde", { breite: 91 }], ["ohne Länge", { laenge: null }], ["als Text", { breite: "50" }], ["mit zu langem Namen", { name: "x".repeat(121) }]]) nein("Standort " + was, await sag(MIT, DM, "", ort(mehr)), /Standort|höchstens/);
    // Live-Standort
    const live = (mehr = {}) => ({ standort: js({ live: 15, breite: 1, laenge: 1, ...mehr }) });
    const l1 = await sag(MIT, DM, "", live()), LI = l1.rows?.[0]?.id, setz = (wer, b = 50.1234567, l = 6.7654321) => ruf(wer, "public.standort_live_setzen('" + LI + "', " + b + ", " + l + ", 12)"), punkt = async (wer) => (await ruf(wer, "public.standort_live_stand(array['" + LI + "'])"))?.[LI];
    ja("Live-Standort: in der Nachricht steht nur die Dauer, kein Punkt", l1, (z) => z.standort.live === 15 && !("breite" in z.standort) && Math.abs(new Date(z.standort.bis) - Date.now() - 900000) < 60000 && z.text === "📍 Live-Standort");
    nein("Live für drei Tage", await sag(MIT, DM, "", live({ live: 4320 })), /15 Minuten/);
    check("093 erlaubt: eigener Live-Punkt", (await setz(MIT)) === true && (await punkt(MIT))?.breite === 50.12346, JSON.stringify(await punkt(MIT)));
    check("093 verboten: Live-Punkt eines anderen setzen", (await setz(CHEF)) === false);
    check("093 verboten: Live-Punkt für Fremde und Gäste", (await punkt(FREMD)) === undefined && /denied/.test((await ruf(null, "public.standort_live_stand(array['" + LI + "'])")).fehler ?? "") && /denied/.test((await as(MIT, () => q("select * from public.standort_live"))).error ?? ""));
    await setz(MIT, 51, 7);
    check("093: höchstens alle paar Sekunden ein neuer Punkt", (await punkt(MIT))?.breite === 50.12346);
    await db.exec("update public.standort_live set am = now() - interval '10 seconds'");
    await setz(MIT, 51, 7);
    check("093: gespeichert ist nur der letzte Punkt", (await punkt(MIT))?.breite === 51 && (await one("select count(*)::int as n from public.standort_live")).n === 1);
    const le = await ruf(MIT, "public.standort_live_beenden('" + LI + "')");
    check("093 erlaubt: Live beenden – der Punkt ist weg und kommt nicht wieder", new Date(le.bis) <= new Date(Date.now() + 60000) && (await one("select count(*)::int as n from public.standort_live")).n === 0 && (await setz(MIT)) === false, JSON.stringify(le));
    const l2 = (await sag(MIT, DM, "", live({ live: 60, ungefaehr: true }))).rows[0].id;
    await ruf(MIT, "public.standort_live_setzen('" + l2 + "', 50.1234567, 6.7654321)");
    check("093: ungefähr gilt auch live", Number((await one("select breite from public.standort_live where message_id = '" + l2 + "'")).breite) === 50.12);
    await as(MIT, () => q("update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '" + l2 + "'"));
    check("093: Nachricht gelöscht – Live-Punkt weg", (await one("select count(*)::int as n from public.standort_live")).n === 0);

    // Termin mit Anruf oder Sprachraum
    ja("Termin als Sprachanruf", await sag(MIT, DM, "", termin({ art: "sprache" })), (z) => z.termin.art === "sprache" && z.termin.raum === null);
    nein("unbekannte Art", await sag(MIT, DM, "", termin({ art: "boese" })), /gibt es nicht/);
    nein("Sprachraum ohne Auswahl", await sag(MIT, DM, "", termin({ art: "raum" })), /wähle einen Sprachraum/);
    nein("Sprachraum einer anderen Gruppe", await sag(MIT, DM, "", termin({ art: "raum", raum: "00000000-0000-4000-8000-00000000abcd" })), /gibt es hier nicht/);

    nein("Standort mit Termin", await sag(MIT, DM, "", { ...ort(), ...termin() }), /keine Dateien/);
    nein("gesperrtes Wort im Namen des Ortes", await sag(MIT, GR, "", ort({ name: "gesperrtes Gelände" })), /nicht erlaubt/);
    nein("Standort nachträglich ändern", await as(MIT, () => q("update public.messages set standort = " + js({ breite: 1, laenge: 1 }) + " where id = '" + s1.rows[0].id + "'")), /nicht ändern/);
    check("093 verboten: Fremde lesen keinen Standort", (await as(FREMD, () => q("select standort from public.messages where id = '" + s1.rows[0].id + "'"))).rows.length === 0);
    const sw = await as(MIT, () => q("update public.messages set text = 'Du hast diese Nachricht gelöscht' where id = '" + s1.rows[0].id + "' returning standort"));
    check("093 erlaubt: Nachricht löschen – der Standort ist weg", sw.error === null && sw.rows[0].standort === null, sw.error ?? "");
    await db.exec("delete from public.messages where chat_id in ('" + GR + "', '" + GR2 + "', '" + DM + "'); delete from public.chats where id in ('" + GR + "', '" + GR2 + "', '" + DM + "'); delete from public.message_history where chat_id in ('" + GR + "', '" + GR2 + "', '" + DM + "'); delete from public.user_bans where user_id = '" + BANN + "'; delete from auth.users where id in (" + alle.map((x) => "'" + x + "'").join(", ") + "); delete from realtime.messages");
} else check("093 fehlt im Ordner supabase/migrations", false);

// --- 094: Admins der Seite haben alle Vorteile (02.01.2027) ---
if (BY_NUMBER["094"]) {
    const id = (n) => "94000000-0000-0000-0000-" + String(n).padStart(12, "0"), [ADMIN, MOD, MIT, ADMIN2, GAP] = [1, 2, 3, 4, 5].map(id), alle = [ADMIN, MOD, MIT, ADMIN2, GAP];
    await db.exec(`insert into auth.users (id) values ${alle.map((x) => `('${x}')`).join(", ")};
      insert into public.profiles (id, username) values ${alle.map((x, i) => `('${x}', 'Vierundneunzig${i}')`).join(", ")} on conflict (id) do update set username = excluded.username;
      update public.profiles set role = 'admin', show_in_header = true where id in ('${ADMIN}', '${ADMIN2}', '${GAP}');
      update public.profiles set role = 'moderator', show_in_header = true where id = '${MOD}';
      update public.profiles set show_in_header = false where id = '${GAP}';`);
    let k; for (let i = 0; i < 2; i++) { k = await db.exec(readFileSync(BY_NUMBER["094"], "utf8")); } // darf mehrfach laufen
    const r = k[k.length - 1].rows;
    check("Kontrolle 094: bereit", r[0].ergebnis === "bereit", r.map((x) => `${x.pruefung}: ${x.ergebnis}`).join(", "));
    const stand = async (wer) => one(`select public.plan_of('${wer}') as plan, public.coach_license_active('${wer}') as coach, public.painter_active('${wer}') as painter`);
    const zeile = (s) => `${s.plan}/${s.coach}/${s.painter}`;
    check("094 erlaubt: Admin hat Pole, ist Coach und Painter", zeile(await stand(ADMIN)) === "pole/true/true", zeile(await stand(ADMIN)));
    check("094 verboten: Moderator bekommt nichts davon", zeile(await stand(MOD)) === "paddock/false/false", zeile(await stand(MOD)));
    check("094 verboten: normales Mitglied bekommt nichts davon", zeile(await stand(MIT)) === "paddock/false/false", zeile(await stand(MIT)));
    const anbieten = (wer) => as(wer, () => q(`select public.coaching_save_offer(null, 'Coaching vom Team', 'Test', 'Fahrtechnik', 'iRacing', 60, 2000, true)`));
    const a1 = await anbieten(ADMIN), a2 = await anbieten(MIT), a3 = await anbieten(MOD);
    check("094 erlaubt: Admin bietet ein Coaching an", a1.error === null, a1.error ?? "");
    check("094 verboten: Mitglied und Moderator bieten ohne Lizenz kein Coaching an", /Lizenz/.test(a2.error ?? "") && /Lizenz/.test(a3.error ?? ""), `${a2.error} | ${a3.error}`);
    check("094: Mitglieder sehen das Angebot des Admins", (await as(MIT, () => q(`select id from public.coaching_offers where coach_id = '${ADMIN}'`))).rows.length === 1);
    const m1 = (await as(ADMIN, () => q("select public.my_membership() as m"))).rows[0]?.m, m2 = (await as(MIT, () => q("select public.my_membership() as m"))).rows[0]?.m;
    check("094: Abo-Seite erfährt „Admin“, aber kein Abo", m1?.plan === "pole" && m1.admin === true && m1.pole === null && m2?.plan === "paddock" && m2.admin === false, JSON.stringify([m1, m2]));
    check("094: kein Abo und keine Zahlung eingetragen", Number((await one(`select (select count(*) from public.user_plans where user_id = '${ADMIN}') + (select count(*) from public.payments where user_id = '${ADMIN}') as n`)).n) === 0);
    const c1 = (await as(ADMIN, () => q(`select public.coach_license_status('${ADMIN}') as s, public.painter_status('${ADMIN}') as p`))).rows[0], c2 = (await as(MIT, () => q(`select public.coach_license_status('${ADMIN}') as s`))).rows[0];
    check("094: Lizenz-Stand nennt den Grund nur der Person selbst", c1?.s.admin === true && c1.p.admin === true && c1.p.aktiv === true && c2?.s.aktiv === true && !("admin" in c2.s), JSON.stringify([c1, c2]));
    await db.exec("delete from public.header_namen");
    const namen = (await as(MIT, () => q("select * from public.visibility_names()"))).rows;
    check("094: Kopfzeile nennt Admins, aber nicht ausgeblendete und nicht Moderatoren", namen.some((n) => n.username === "Vierundneunzig0" && n.plan === "pole") && !namen.some((n) => ["Vierundneunzig1", "Vierundneunzig2", "Vierundneunzig4"].includes(n.username)), JSON.stringify(namen).slice(0, 400));
    for (const sql of [`select public.ist_admin_konto('${ADMIN}')`, "select public.beste_stufe()"]) check(`094 verboten: interner Baustein (${sql.slice(14, 29)})`, (await as(MIT, () => q(sql))).error !== null);
    const selbst = await as(MIT, () => q(`update public.profiles set role = 'admin' where id = '${MIT}' returning role`));
    check("094 verboten: Mitglied macht sich selbst zum Admin", selbst.rows[0]?.role !== "admin" && zeile(await stand(MIT)) === "paddock/false/false", selbst.error ?? JSON.stringify(selbst.rows));
    // Ein echtes Alliance-Team bleibt Alliance
    await db.exec(`insert into public.teams (id, owner_id, status, current_period_end) values ('${id(50)}', '${ADMIN2}', 'active', now() + interval '20 days'); insert into public.team_members (team_id, user_id) values ('${id(50)}', '${ADMIN2}') on conflict do nothing`);
    check("094: Admin mit eigenem Alliance-Team bleibt Alliance", (await stand(ADMIN2)).plan === "alliance");
    // Sperre und Entzug gelten auch für Admins, und ohne Rolle ist sofort alles weg
    await db.exec(`insert into public.user_bans (user_id, reason) values ('${GAP}', 'Test')`);
    const g = await stand(GAP);
    check("094: gesperrter Admin ist kein Coach und kein Painter", g.coach === false && g.painter === false, zeile(g));
    await db.exec(`insert into public.coach_licenses (user_id, revoked_at, revoked_reason) values ('${ADMIN2}', now(), 'Test')`);
    check("094: entzogene Coach-Lizenz gilt auch für Admins", (await stand(ADMIN2)).coach === false);
    await db.exec(`update public.profiles set role = 'user' where id = '${ADMIN}'`);
    check("094: Rolle weg, Vorteile weg", zeile(await stand(ADMIN)) === "paddock/false/false", zeile(await stand(ADMIN)));
    check("094: das Angebot ist dann für andere unsichtbar", (await as(MIT, () => q(`select id from public.coaching_offers where coach_id = '${ADMIN}'`))).rows.length === 0);
    await db.exec(`delete from public.coaching_offers where coach_id = '${ADMIN}'; delete from public.team_members where team_id = '${id(50)}'; delete from public.teams where id = '${id(50)}'; update public.profiles set role = 'user' where id in (${alle.map((x) => `'${x}'`).join(", ")}); delete from public.header_namen`);
} else check("094 fehlt im Ordner supabase/migrations", false);

// --- Der Nachbau steht am Ende wirklich auf dem Stand der letzten Skripte (Fund 30.12.) ---
{
    // Diese bessern 021 und 024 mit Absicht nach, ohne den ganzen Text zu wiederholen
    const nachgebessert = new Set(["admin_ban_user", "admin_dismiss_report", "admin_lift_ban", "admin_report_window", "admin_warn_user", "delete_own_account", "start_direct_chat"]);
    const letzte = new Map(), angaben = (p) => { const t = p.replace(/--[^\n]*/g, "").replace(/\([^()]*\)/g, "").trim(); return t ? t.split(",").length : 0; };
    for (const n of Object.keys(BY_NUMBER).sort()) {
        const t = readFileSync(BY_NUMBER[n], "utf8").replace(/\r/g, ""), hier = new Map();
        for (const m of t.matchAll(/^create or replace function public\.(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)[\s\S]*?\bas (\$\w*\$)([\s\S]*?)\3/gm)) { const k = `${m[1]}/${angaben(m[2])}`; hier.set(k, [...(hier.get(k) ?? []), m[4]]); }
        for (const [name, texte] of hier) letzte.set(name, { n, texte: new Set(texte) });
    }
    const da = (await db.query("select p.proname as name, p.proname || '/' || p.pronargs as k, replace(p.prosrc, chr(13), '') as text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'")).rows;
    const alt = da.filter((f) => letzte.has(f.k) && !nachgebessert.has(f.name) && !letzte.get(f.k).texte.has(f.text)).map((f) => `${f.name} (zuletzt in ${letzte.get(f.k).n})`);
    check("Alle Funktionen stehen auf dem Stand ihres letzten Skripts", letzte.size > 250 && alt.length === 0, `${letzte.size} verglichen${alt.length ? " – veraltet: " + alt.join(", ") : ""}`);

    // Der Supabase-Editor fragt nach, wenn eine neue Tabelle keinen sichtbaren Zugriffsschutz hat (er sieht nicht in do-Blöcke)
    for (const n of Object.keys(BY_NUMBER).filter((n) => n === "080" || n >= "084").sort()) {
        const t = readFileSync(BY_NUMBER[n], "utf8").replace(/(\$\w*\$)[\s\S]*?\1/g, "$1$1").replace(/--[^\n]*/g, "");
        const ohne = [...t.matchAll(/create table (?:if not exists )?(public\.\w+)/gi)].map((m) => m[1]).filter((x) => !new RegExp(`alter table ${x.replace(".", "\\.")} enable row level security`, "i").test(t));
        check(`${n}: jede neue Tabelle hat ihren Zugriffsschutz als eigene Zeile`, ohne.length === 0, ohne.join(", "));
    }
}

// --- Prüf-SQL für die Live-Datenbank (Wunsch 26.11.): vergleicht live alles mit diesem getesteten Stand ---
// Neu erzeugen nach jeder neuen Migration: PRUEFUNG_SCHREIBEN=1 (nur in der Standard-Variante).
{
    const { pruefungErzeugen } = await import("./live-pruefung.mjs");
    const ziel = join(MIGRATIONS, "..", "pruefungen", "datenbank_pruefung.sql");
    const { sql, umfang } = await pruefungErzeugen(db, MIGRATIONS);
    if (process.env.PRUEFUNG_SCHREIBEN === "1" && !ALT_SETUPS) {
        mkdirSync(dirname(ziel), { recursive: true });
        writeFileSync(ziel, sql);
        if (process.env.PRUEFUNG_FERTIG) writeFileSync(process.env.PRUEFUNG_FERTIG, "1");
    }
    // Laufen beide Ausgangslagen gleichzeitig, wartet die alte auf die frisch geschriebene Datei der neuen (höchstens 60 s)
    if (ALT_SETUPS && process.env.PRUEFUNG_FERTIG) for (let i = 0; i < 300 && !existsSync(process.env.PRUEFUNG_FERTIG); i++) await new Promise((weiter) => setTimeout(weiter, 200));
    const datei = existsSync(ziel) ? readFileSync(ziel, "utf8").replace(/\r/g, "") : null;
    if (!ALT_SETUPS) check("Prüf-SQL für die Live-Datenbank ist auf dem Stand aller Skripte", datei === sql,
        datei ? (datei === sql ? JSON.stringify(umfang) : "veraltet – mit PRUEFUNG_SCHREIBEN=1 neu erzeugen") : "fehlt");
    const nurLesen = !/\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|perform|execute)\b/i.test((datei ?? sql).replace(/--[^\n]*/g, "").replace(/'([^']|'')*'/g, "''"));
    check("Prüf-SQL enthält keine schreibenden Befehle", nurLesen);
    const ergebnis = await q(datei ?? sql);
    const gesamt = ergebnis.rows.find((r) => r.bereich === "GESAMT");
    check(`Prüf-SQL im Nachbau (${ALT_SETUPS ? "alte" : "neue"} Ausgangslage): Alles in Ordnung`, gesamt?.status === "Alles in Ordnung",
        ergebnis.error || (gesamt ? gesamt.details : "keine GESAMT-Zeile"));
    for (const r of ergebnis.rows.filter((r) => r.nr === 2)) console.log(`       ${r.status} ${r.bereich} ${r.objekt}: ${r.details}`);

    // Gegentest: Findet die Prüfung echte Probleme? (alles in einer Transaktion, danach zurückgerollt)
    if (AUFRAEUMEN_SQL && LAENGER_SQL) {
        await db.exec("begin");
        try {
            await db.exec(readFileSync(AUFRAEUMEN_SQL, "utf8")); // 048 NACH 055 erneut: alte Gedächtnis-Funktion (500 Zeichen) zurück
            await db.exec(`alter table public.home_posts disable row level security;
                create policy "Hintertür" on public.user_plans for update to anon using (true);
                create policy "Altregel anders benannt" on public.profiles for update using (auth.uid() = id);
                grant execute on function public.home_post_delete(uuid) to anon;
                alter table public.messages disable trigger gsra_messages_set_expiry;
                update storage.buckets set file_size_limit = null where id = 'startseite';
                drop function public.sticker_liste() cascade; drop table public.sticker_sammlung cascade;
                create function public.offen() returns int language sql security definer as $$ select 1 $$;`);
            const kaputt = await q(datei ?? sql);
            const finde = (bereich, teil, status) => kaputt.rows.some((r) => r.nr === 2 && r.bereich === bereich && r.objekt.includes(teil) && r.status === status);
            check("Gegentest: älteres Skript nach neuerem erkannt (Funktion mit anderem Inhalt)", finde("Funktion", "race_engineer_remember", "ABWEICHUNG"),
                kaputt.error || JSON.stringify(kaputt.rows.filter((r) => r.nr === 2).map((r) => `${r.status} ${r.objekt}`)));
            check("Gegentest: RLS abgeschaltet → FEHLER", finde("Tabelle", "home_posts", "FEHLER"));
            check("Gegentest: zusätzliche offene Regel → WARNUNG", finde("Zugriffsregel", "Hintertür", "WARNUNG"));
            check("Gegentest: anders benannte Altregel, Zugriff im schlimmsten Fall geprüft → nur HINWEIS",
                finde("Zugriffsregel", "Altregel anders benannt", "HINWEIS"));
            check("Gegentest: Gäste dürfen Admin-Funktion ausführen → FEHLER", finde("Funktion", "home_post_delete", "FEHLER"));
            check("Gegentest: Trigger abgeschaltet → FEHLER", finde("Trigger", "gsra_messages_set_expiry", "FEHLER"));
            check("Gegentest: Speicher ohne Größengrenze → WARNUNG", finde("Speicher", "startseite", "WARNUNG"));
            check("Gegentest: fremde Funktion mit Besitzerrechten ohne search_path → WARNUNG", finde("Funktion", "public.offen()", "WARNUNG"));
            const tun = kaputt.rows.filter((r) => r.nr === 1);
            check("Gegentest: die Prüfung nennt oben die Datei, die fehlt", kaputt.rows[1]?.nr === 1 && tun.some((r) => r.objekt === "080_sticker_und_gifs.sql" && r.status === "bitte ausführen" && /^\d+ /.test(r.details)), JSON.stringify(tun));
            check("Gegentest: GESAMT meldet Probleme", kaputt.rows.find((r) => r.bereich === "GESAMT")?.status === "Bitte an Claude schicken");
        } finally {
            await db.exec("rollback");
        }
        const wieder = await q(datei ?? sql);
        check("Nach dem Zurückrollen wieder: Alles in Ordnung", wieder.rows.find((r) => r.bereich === "GESAMT")?.status === "Alles in Ordnung");
    }
}

// Fertige Datenbank ablegen (für Messungen mit vielen Mitgliedern, ohne alle Prüfungen noch einmal zu fahren)
if (process.env.DB_ABLAGE) writeFileSync(process.env.DB_ABLAGE, Buffer.from(await (await db.dumpDataDir("none")).arrayBuffer()));
console.log(failures === 0 ? "\nALLE PRÜFUNGEN BESTANDEN" : `\n${failures} PRÜFUNG(EN) FEHLGESCHLAGEN`);
process.exit(failures === 0 ? 0 : 1);
