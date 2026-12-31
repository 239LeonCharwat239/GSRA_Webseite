-- =========================================================
-- GSRA – 089: Mitteilungen aufs Gerät – Nachrichten, Anrufe, Erinnerungen (Wunsch 30.12.)
-- =========================================================
--  * Ein Gerät meldet sich mit einer eigenen Adresse an (Web-Push). Die Tabelle kennt auch „android“ und „ios“: Die spätere
--    Handy-App trägt sich hier ein, alles andere bleibt gleich.
--  * Jede neue Nachricht legt höchstens EINE Zeile je Person und Chat in eine Warteschlange, und nur für Leute, die ein Gerät
--    angemeldet haben. Fünf Nachrichten hintereinander ergeben eine Mitteilung („5 neue Nachrichten“).
--  * Verschickt wird von der Funktion „mitteilungen“. Sie wird höchstens alle 3 Sekunden angestoßen – für die ganze
--    Plattform zusammen, egal ob 100 oder 5 Millionen Mitglieder. Die Kosten wachsen darum nicht mit.
--  * Wer gerade am PC aktiv ist, bekommt die Mitteilung 25 Sekunden später – und gar nicht, wenn er bis dahin gelesen hat.
--  * Anrufe klingeln auf dem Gerät bis zu viermal nach, solange niemand abhebt. „Ablehnen“ geht direkt aus der Mitteilung;
--    das Kennwort dafür gilt nur für diesen einen Anruf.
--  * Große Gruppen: Mitteilung nur, wenn man selbst erwähnt wird. Stumme Chats, Blockierte und leise Nachrichten: nie.
--  * Schlüsselpaar für den Versand: erzeugt die Funktion selbst beim ersten Lauf. Der geheime Teil liegt in einer Tabelle,
--    die nur der Server lesen kann; niemand muss etwas eintragen.
-- Voraussetzung: 079, 081, 085, 086. Darf mehrfach laufen. Danach die Funktion „mitteilungen“ hochladen (JWT-Prüfung bleibt an).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.push_geraete (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  art        text not null default 'web' check (art in ('web', 'android', 'ios')),
  adresse    text not null unique check (char_length(adresse) between 20 and 1000),
  schluessel text,
  geheim     text,
  name       text not null default 'Gerät' check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  zuletzt    timestamptz,                             -- letzte angekommene Mitteilung
  fehler     smallint not null default 0
);
-- Nur die Mitteilungs-Dienste der Browser: Der Server ruft diese Adressen auf, darum keine beliebigen
alter table public.push_geraete drop constraint if exists push_geraete_web_adresse;
alter table public.push_geraete add constraint push_geraete_web_adresse check (art <> 'web' or (
  adresse ~ '^https://(fcm\.googleapis\.com|[a-z0-9]+\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9-]+\.push\.apple\.com)/[!-~]+$'
  and coalesce(schluessel, '') ~ '^[A-Za-z0-9_-]{87}$' and coalesce(geheim, '') ~ '^[A-Za-z0-9_-]{22}$'));
create index if not exists push_geraete_user_idx on public.push_geraete (user_id);

create table if not exists public.push_wahl (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nachrichten boolean not null default true,
  anrufe      boolean not null default true,
  vorschau    boolean not null default true,          -- Text der Nachricht zeigen (sonst nur „Neue Nachricht“)
  ruhe_ab     time,                                   -- Ruhezeit, z. B. 22:00 bis 07:00
  ruhe_bis    time,
  zone        text not null default 'Europe/Berlin'
);

-- Warteschlange: eine Zeile je Person und Anlass. „id“ ist zugleich das Kennwort für „Ablehnen“
create table if not exists public.push_warte (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  art       text not null check (art in ('nachricht', 'anruf', 'erinnerung', 'test')),
  bezug     text not null,                            -- Chat, Anruf oder gemerkte Nachricht
  chat_id   uuid references public.chats(id) on delete cascade,
  nachricht text,                                     -- neueste Nachricht
  anzahl    integer not null default 1,
  versuch   smallint not null default 0,              -- Anruf: wie oft schon geklingelt
  ab        timestamptz not null default now(),
  seit      timestamptz not null default now(),
  unique (user_id, art, bezug)
);
create index if not exists push_warte_ab_idx on public.push_warte (ab);
create index if not exists push_warte_anruf_idx on public.push_warte (bezug) where art = 'anruf';

create table if not exists public.push_schluessel (
  eins         boolean primary key default true check (eins),
  oeffentlich  text not null,
  geheim       jsonb not null,
  created_at   timestamptz not null default now()
);
create table if not exists public.push_lauf (
  eins boolean primary key default true check (eins),
  am   timestamptz not null default '-infinity'
);
insert into public.push_lauf (eins) values (true) on conflict do nothing;

alter table public.push_geraete enable row level security;
alter table public.push_wahl enable row level security;
alter table public.push_warte enable row level security;
alter table public.push_schluessel enable row level security;
alter table public.push_lauf enable row level security;

do $$
declare t text;
begin
  foreach t in array array['push_geraete', 'push_wahl', 'push_warte', 'push_schluessel', 'push_lauf'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists "GSRA: nicht für gesperrte Konten" on public.%I', t);
    execute format('create policy "GSRA: nicht für gesperrte Konten" on public.%I as restrictive for all to authenticated '
                   'using ((select not public.is_banned())) with check ((select not public.is_banned()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------
-- 2) Eigene Geräte und Einstellungen
-- ---------------------------------------------------------
create or replace function public.push_stand()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then null else jsonb_build_object(
    'schluessel', (select s.oeffentlich from public.push_schluessel s),
    'geraete', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'art', g.art, 'seit', g.created_at, 'zuletzt', g.zuletzt,
                                                             'kennung', left(encode(sha256(convert_to(g.adresse, 'UTF8')), 'hex'), 16)) order by g.created_at)
                           from public.push_geraete g where g.user_id = auth.uid()), '[]'::jsonb),
    'wahl', coalesce((select to_jsonb(w) - 'user_id' from public.push_wahl w where w.user_id = auth.uid()),
                     '{"nachrichten": true, "anrufe": true, "vorschau": true, "ruhe_ab": null, "ruhe_bis": null, "zone": "Europe/Berlin"}'::jsonb)) end;
$$;

create or replace function public.push_anmelden(_adresse text, _schluessel text, _geheim text, _name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _id  uuid;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-push:' || _ich::text, 0));
  -- Dasselbe Gerät mit einem anderen Konto: Es gehört danach dem neuen. Nur, wer auch das Geheimnis des Geräts kennt
  begin
    insert into public.push_geraete (user_id, art, adresse, schluessel, geheim, name)
      values (_ich, 'web', _adresse, _schluessel, _geheim, left(coalesce(nullif(btrim(regexp_replace(_name, '[[:cntrl:]<>]', '', 'g')), ''), 'Gerät'), 60))
    on conflict (adresse) do update set user_id = excluded.user_id, schluessel = excluded.schluessel, name = excluded.name, fehler = 0
      where push_geraete.geheim = excluded.geheim
    returning id into _id;
  exception when check_violation or not_null_violation then
    raise exception 'Dieses Gerät lässt sich nicht anmelden.';
  end;
  if _id is null then raise exception 'Dieses Gerät lässt sich nicht anmelden.'; end if;
  delete from public.push_warte w where w.user_id in (select g.user_id from public.push_geraete g where g.id = _id) and w.seit < now() - interval '1 day';
  -- Höchstens 10 Geräte; das älteste fällt weg
  delete from public.push_geraete g where g.user_id = _ich and g.id not in (select x.id from public.push_geraete x where x.user_id = _ich order by x.created_at desc, x.id limit 10) and g.id <> _id;
  return public.push_stand();
end;
$$;

-- Abmelden: beim Ausschalten und beim Abmelden vom Konto (über die Adresse), oder aus der Geräteliste (über die Nummer)
create or replace function public.push_abmelden(_adresse text default null, _id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return null; end if;
  delete from public.push_geraete where user_id = auth.uid() and (adresse = _adresse or id = _id);
  return public.push_stand();
end;
$$;

create or replace function public.push_wahl_setzen(_wahl jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich  uuid := auth.uid();
  _zone text := left(coalesce(_wahl ->> 'zone', 'Europe/Berlin'), 60);
  _ab   time;
  _bis  time;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if jsonb_typeof(_wahl) is distinct from 'object' then raise exception 'Das hat nicht geklappt.'; end if;
  begin
    perform now() at time zone _zone;
  exception when others then _zone := 'Europe/Berlin';
  end;
  begin
    _ab := nullif(_wahl ->> 'ruhe_ab', '')::time;
    _bis := nullif(_wahl ->> 'ruhe_bis', '')::time;
  exception when others then raise exception 'Bitte gib die Ruhezeit als Uhrzeit ein.';
  end;
  if _ab is null or _bis is null or _ab = _bis then _ab := null; _bis := null; end if;
  insert into public.push_wahl (user_id, nachrichten, anrufe, vorschau, ruhe_ab, ruhe_bis, zone)
    values (_ich, _wahl -> 'nachrichten' is distinct from 'false'::jsonb, _wahl -> 'anrufe' is distinct from 'false'::jsonb,
            _wahl -> 'vorschau' is distinct from 'false'::jsonb, _ab, _bis, _zone)
  on conflict (user_id) do update set nachrichten = excluded.nachrichten, anrufe = excluded.anrufe, vorschau = excluded.vorschau,
    ruhe_ab = excluded.ruhe_ab, ruhe_bis = excluded.ruhe_bis, zone = excluded.zone;
  return public.push_stand();
end;
$$;

-- Hat die Person gerade Ruhezeit? Auch über Mitternacht hinweg
create or replace function public.push_ruhe(_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select case when w.ruhe_ab is null then false
                               when w.ruhe_ab < w.ruhe_bis then (now() at time zone w.zone)::time >= w.ruhe_ab and (now() at time zone w.zone)::time < w.ruhe_bis
                               else (now() at time zone w.zone)::time >= w.ruhe_ab or (now() at time zone w.zone)::time < w.ruhe_bis end
                     from public.push_wahl w where w.user_id = _user), false);
$$;

-- ---------------------------------------------------------
-- 3) Anstoßen: höchstens alle 3 Sekunden, für die ganze Plattform
-- ---------------------------------------------------------
create or replace function public.push_anstossen(_sofort boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _abstand interval := case when _sofort then interval '1 second' else interval '3 seconds' end;
  _key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xcXl2cG1kZGFhc3RhY2xkYnl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0MzAzNzUsImV4cCI6MjEwMzAwNjM3NX0.OWY2FUS7n9Jw-6FP0Hp1B9aY6AUAkEpZ6Xd7MpS0GLI';
begin
  -- Erst nur nachsehen (ohne Sperre), dann höchstens einer: Schreibende warten hier nie aufeinander
  if exists (select 1 from public.push_lauf where am > now() - _abstand) then return; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('gsra-push-lauf', 0)) then return; end if;
  if to_regnamespace('net') is null then return; end if;
  update public.push_lauf set am = now() where am <= now() - _abstand;
  if not found then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
    using 'https://mqqyvpmddaastacldbyy.supabase.co/functions/v1/mitteilungen',
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || _key, 'apikey', _key), '{}'::jsonb;
exception when others then
  raise log 'push_anstossen: %', sqlerrm; -- eine Mitteilung darf nie eine Nachricht verhindern
end;
$$;

-- ---------------------------------------------------------
-- 4) Neue Nachricht oder Anruf → Warteschlange
-- ---------------------------------------------------------
-- Wen geht eine Nachricht an? Einzelchat: den anderen. Gruppen je nach Größe
create or replace function public.push_ziele(_m public.messages)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _c public.chats%rowtype;
  _n integer;
begin
  select * into _c from public.chats where id = _m.chat_id;
  if _c.title is null or _c.user1_id is distinct from _c.user2_id then
    return query select case when _c.user1_id = _m.sender_id then _c.user2_id else _c.user1_id end;
    return;
  end if;
  select count(*) into _n from (select 1 from public.chat_members m where m.chat_id = _m.chat_id limit 201) x;
  return query
    select x.user_id from (select m.user_id from public.chat_members m where m.chat_id = _m.chat_id and (_n <= 200 or m.user_id = any (coalesce(_m.erwaehnt, '{}')))
                           union select _c.user1_id where _n <= 200) x
     where x.user_id <> _m.sender_id
       -- bis 50 Mitglieder jede Nachricht (außer in öffentlichen Gruppen), sonst nur Erwähnungen; „@alle“ bis 200 Mitglieder
       and (x.user_id = any (coalesce(_m.erwaehnt, '{}')) or _m.alle_erwaehnt or (_n <= 50 and not coalesce(_c.is_public, false)))
       and (_m.channel_id is null or public.channel_stufe(_m.channel_id, x.user_id) >= 1);
end;
$$;

create or replace function public.push_nachricht()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _c public.chats%rowtype;
begin
  if new.sender_id is null or not exists (select 1 from public.push_geraete) then return null; end if;
  select * into _c from public.chats where id = new.chat_id;
  if _c.id is null or (_c.title is null and _c.user1_id = _c.user2_id) then return null; end if; -- Notizen an mich

  if new.anruf is not null then
    if new.anruf ? 'ende' then return null; end if;
    insert into public.push_warte (user_id, art, bezug, chat_id, nachricht)
      select z.id, 'anruf', new.anruf ->> 'id', new.chat_id, new.id::text from public.anruf_klingelziele(new.chat_id, new.sender_id) z(id)
       where exists (select 1 from public.push_geraete g where g.user_id = z.id)
         and coalesce((select w.anrufe from public.push_wahl w where w.user_id = z.id), true) and not public.push_ruhe(z.id)
    on conflict (user_id, art, bezug) do nothing;
    if found then perform public.push_anstossen(true); end if;
    return null;
  end if;
  if new.leise then return null; end if;

  insert into public.push_warte (user_id, art, bezug, chat_id, nachricht, ab)
    select z.id, 'nachricht', new.chat_id::text, new.chat_id, new.id::text,
           -- Gerade am PC aktiv und nicht im Rennen: erst in 25 Sekunden, falls bis dahin nicht gelesen
           case when exists (select 1 from public.user_presence p where p.user_id = z.id and p.offline_at is null and p.current_game is null
                                and p.last_seen_at > now() - interval '90 seconds') then now() + interval '25 seconds' else now() end
      from public.push_ziele(new) z(id)
     where z.id is not null and z.id <> new.sender_id
       and exists (select 1 from public.push_geraete g where g.user_id = z.id)
       and coalesce((select w.nachrichten from public.push_wahl w where w.user_id = z.id), true)
       and (z.id = any (coalesce(new.erwaehnt, '{}')) or not exists (select 1 from public.chat_mutes s where s.chat_id = new.chat_id and s.user_id = z.id and s.bis > now()))
       and not exists (select 1 from public.user_blocks b where b.blocker_id = z.id and b.blocked_id = new.sender_id)
       and not public.push_ruhe(z.id)
  on conflict (user_id, art, bezug) do update set anzahl = least(999, push_warte.anzahl + 1), nachricht = excluded.nachricht;
  if found then perform public.push_anstossen(); end if;
  return null;
exception when others then
  raise log 'push_nachricht: %', sqlerrm; -- eine Mitteilung darf nie eine Nachricht verhindern
  return null;
end;
$$;
drop trigger if exists gsra_messages_push on public.messages;
create trigger gsra_messages_push after insert on public.messages for each row execute function public.push_nachricht();

-- Anruf zu Ende oder angenommen: gleich Bescheid geben, damit das Gerät nicht weiterklingelt
create or replace function public.push_anruf_stand()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.ended_at is not null and old.ended_at is null) or (new.angenommen_am is not null and old.angenommen_am is null) then
    -- In Gruppen klingelt es bei den anderen weiter, wenn die erste Person abhebt
    update public.push_warte w set ab = now()
     where w.art = 'anruf' and w.bezug = new.id::text
       and (new.ended_at is not null or exists (select 1 from public.chats c where c.id = new.chat_id and (c.title is null or c.user1_id is distinct from c.user2_id))
            or exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = new.id and t.user_id = w.user_id and t.dabei));
    if found then perform public.push_anstossen(true); end if;
  end if;
  return null;
exception when others then
  raise log 'push_anruf_stand: %', sqlerrm;
  return null;
end;
$$;
drop trigger if exists gsra_anrufe_push on public.anrufe;
create trigger gsra_anrufe_push after update on public.anrufe for each row execute function public.push_anruf_stand();

-- Jemand holt mich in einen laufenden Gruppenanruf oder Sprachraum (086 prüft Rechte, Blockierungen und Limits)
create or replace function public.push_ruf()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.push_warte (user_id, art, bezug, chat_id)
    select new.user_id, 'anruf', new.anruf_id::text, a.chat_id from public.anrufe a
     where a.id = new.anruf_id and exists (select 1 from public.push_geraete g where g.user_id = new.user_id)
       and coalesce((select w.anrufe from public.push_wahl w where w.user_id = new.user_id), true) and not public.push_ruhe(new.user_id)
  on conflict (user_id, art, bezug) do update set ab = now(), versuch = 0;
  if found then perform public.push_anstossen(true); end if;
  return null;
exception when others then
  raise log 'push_ruf: %', sqlerrm; -- eine Mitteilung darf nie das Klingeln verhindern
  return null;
end;
$$;
drop trigger if exists gsra_anruf_rufe_push on public.anruf_rufe;
create trigger gsra_anruf_rufe_push after insert on public.anruf_rufe for each row execute function public.push_ruf();

-- „Ablehnen“ direkt in der Mitteilung. Das Gerät ist dabei nicht angemeldet; die Nummer der Mitteilung gilt nur für
-- diesen einen Anruf und verschwindet mit ihm. Mehr als ablehnen kann man damit nicht.
create or replace function public.push_ablehnen(_kennwort uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare _w public.push_warte%rowtype;
begin
  delete from public.push_warte where id = _kennwort and art = 'anruf' returning * into _w;
  if _w.id is null then return false; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', _w.user_id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _w.user_id::text, true);
  perform public.anruf_ablehnen(_w.bezug::uuid);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  return true;
end;
$$;

-- Probe aus den Einstellungen
create or replace function public.push_testen()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _ich uuid := auth.uid();
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not exists (select 1 from public.push_geraete where user_id = _ich) then raise exception 'Schalte die Mitteilungen auf diesem Gerät zuerst ein.'; end if;
  insert into public.push_warte (user_id, art, bezug) values (_ich, 'test', 'test') on conflict (user_id, art, bezug) do nothing;
  perform public.push_anstossen(true);
end;
$$;

-- ---------------------------------------------------------
-- 5) Nur für den Server: abholen, Ergebnis melden, Schlüssel
-- ---------------------------------------------------------
create or replace function public.push_holen(_max integer default 200)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _w     public.push_warte%rowtype;
  _m     public.messages%rowtype;
  _a     public.anrufe%rowtype;
  _c     public.chats%rowtype;
  _holt  uuid;   -- hat mich jemand in diesen Anruf geholt?
  _vor   boolean;
  _aus   jsonb := '[]'::jsonb;
  _was   jsonb;
  _name  text;
  _text  text;
  _titel text;
  _ger   jsonb;
begin
  for _w in select * from public.push_warte where ab <= now() order by (art = 'anruf') desc, ab limit greatest(1, least(500, coalesce(_max, 200))) for update skip locked loop
    _was := null; _m := null; _a := null; _c := null;
    _vor := coalesce((select x.vorschau from public.push_wahl x where x.user_id = _w.user_id), true);
    if _w.chat_id is not null then select * into _c from public.chats where id = _w.chat_id; end if;
    if _w.nachricht is not null then select * into _m from public.messages where id::text = _w.nachricht; end if;
    _name := left(coalesce((select p.username from public.profiles p where p.id = _m.sender_id), 'Jemand'), 40);
    _titel := case when _c.title is not null and _c.user1_id = _c.user2_id then left(_c.title, 60) end; -- Gruppenname

    if _w.art = 'anruf' then
      select * into _a from public.anrufe where id = _w.bezug::uuid;
      _holt := (select r.von from public.anruf_rufe r where r.anruf_id = _a.id and r.user_id = _w.user_id and r.am > now() - interval '60 seconds' order by r.am desc limit 1);
      if _holt is not null then _name := left(coalesce((select p.username from public.profiles p where p.id = _holt), 'Jemand'), 40); end if;
      if _a.id is not null and _a.ended_at is null and (_holt is not null or _a.started_at > now() - interval '60 seconds') and _w.versuch < 4
         and not exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _a.id and t.user_id = _w.user_id and t.dabei)
         and (_titel is not null or _a.angenommen_am is null) then
        _was := jsonb_build_object('art', 'anruf', 'titel', coalesce(_titel, _name), 'text', case when _holt is not null then _name || ' holt dich in den ' when _titel is null then '' else _name || ' startet einen ' end
                                     || case when _a.channel_id is not null then 'Sprachraum' when _a.video then 'Videoanruf' else 'Sprachanruf' end || case when _titel is null then ' für dich' else '' end,
                                   'marke', 'anruf-' || _a.id, 'ziel', '/messenger.html?chat=' || _w.chat_id || '&anruf=1', 'kennwort', _w.id);
        update public.push_warte set versuch = versuch + 1, ab = now() + interval '9 seconds' where id = _w.id;
      else
        delete from public.push_warte where id = _w.id;
        if _w.versuch > 0 then
          _was := jsonb_build_object('art', 'anruf-ende', 'titel', coalesce(_titel, _name), 'marke', 'anruf-' || _w.bezug, 'ziel', '/messenger.html?chat=' || _w.chat_id,
                                     'verpasst', not exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _a.id and t.user_id = _w.user_id),
                                     'text', case when exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _a.id and t.user_id = _w.user_id) then 'Auf einem anderen Gerät angenommen' else 'Verpasster Anruf' end);
        end if;
      end if;
    elsif _w.art = 'nachricht' then
      delete from public.push_warte where id = _w.id;
      if _m.id is not null and _m.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht')
         and _m.created_at > coalesce(case when _m.channel_id is null then (select r.last_read_at from public.chat_reads r where r.chat_id = _w.chat_id and r.user_id = _w.user_id) end, '-infinity')
         and _m.created_at > coalesce((select r.last_read_at from public.channel_reads r where r.user_id = _w.user_id and r.channel_id = coalesce(_m.channel_id, _m.chat_id)), '-infinity') then
        _text := case when _w.anzahl > 1 and not _vor then _w.anzahl || ' neue Nachrichten'
                      when not _vor or (to_jsonb(_m) ->> 'expires_at') is not null then 'Neue Nachricht'
                      when (to_jsonb(_m) ->> 'audio_url') is not null then '🎤 Sprachnachricht'
                      when coalesce(btrim(_m.text), '') <> '' then left(btrim(_m.text), 180)
                      when (to_jsonb(_m) ->> 'image_url') is not null then '📎 Bild oder Datei'
                      else 'Neue Nachricht' end;
        if _titel is not null then _text := _name || ': ' || _text; end if;
        if _vor and _w.anzahl > 1 then _text := _text || E'\n' || case when _w.anzahl = 2 then 'und eine weitere Nachricht' else 'und ' || (_w.anzahl - 1) || ' weitere Nachrichten' end; end if;
        _was := jsonb_build_object('art', 'nachricht', 'titel', coalesce(_titel, _name), 'text', _text, 'marke', 'chat-' || _w.chat_id, 'ziel', '/messenger.html?chat=' || _w.chat_id);
      end if;
    elsif _w.art = 'erinnerung' then
      delete from public.push_warte where id = _w.id;
      if _m.id is not null then
        _was := jsonb_build_object('art', 'erinnerung', 'titel', 'Erinnerung', 'text', case when _vor and coalesce(btrim(_m.text), '') <> '' then left(btrim(_m.text), 180) else 'Du wolltest an eine Nachricht erinnert werden' end,
                                   'marke', 'erinnerung-' || _w.bezug, 'ziel', '/messenger.html?chat=' || _w.chat_id || '&msg=' || _w.nachricht);
      end if;
    else
      delete from public.push_warte where id = _w.id;
      _was := jsonb_build_object('art', 'test', 'titel', 'GSRA', 'text', 'Mitteilungen funktionieren auf diesem Gerät.', 'marke', 'test', 'ziel', '/messenger.html');
    end if;

    if _was is not null and not exists (select 1 from public.user_bans b where b.user_id = _w.user_id and b.lifted_at is null and (b.banned_until is null or b.banned_until > now())) then
      select jsonb_agg(jsonb_build_object('id', g.id, 'art', g.art, 'adresse', g.adresse, 'schluessel', g.schluessel, 'geheim', g.geheim)) into _ger from public.push_geraete g where g.user_id = _w.user_id;
      if _ger is not null then _aus := _aus || jsonb_build_array(jsonb_build_object('was', _was, 'geraete', _ger)); end if;
    end if;
  end loop;
  return jsonb_build_object('liste', _aus, 'naechste', (select extract(epoch from min(ab) - now()) from public.push_warte));
end;
$$;

create or replace function public.push_ergebnis(_weg uuid[], _ok uuid[], _fehler uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_geraete where id = any (coalesce(_weg, '{}'));
  update public.push_geraete set zuletzt = now(), fehler = 0 where id = any (coalesce(_ok, '{}')) and (fehler > 0 or zuletzt is null or zuletzt < now() - interval '1 day');
  update public.push_geraete set fehler = fehler + 1 where id = any (coalesce(_fehler, '{}'));
  delete from public.push_geraete where fehler >= 20;
end;
$$;

create or replace function public.push_schluessel_lesen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('oeffentlich', s.oeffentlich, 'geheim', s.geheim) from public.push_schluessel s;
$$;
create or replace function public.push_schluessel_legen(_oeffentlich text, _geheim jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(_oeffentlich, '') !~ '^[A-Za-z0-9_-]{87}$' or jsonb_typeof(_geheim) is distinct from 'object' then raise exception 'Der Schlüssel ist ungültig.'; end if;
  insert into public.push_schluessel (oeffentlich, geheim) values (_oeffentlich, _geheim) on conflict do nothing; -- nie überschreiben: sonst wären alle Geräte abgemeldet
  return public.push_schluessel_lesen();
end;
$$;

-- Jede Minute: fällige Erinnerungen, Liegengebliebenes anstoßen, Altes weg
create or replace function public.push_takt()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.push_warte (user_id, art, bezug, chat_id, nachricht)
    select k.user_id, 'erinnerung', k.message_id::text, m.chat_id, m.id::text
      from public.message_marks k join public.messages m on m.id = k.message_id
     where k.erinnern_am is not null and k.erinnern_am > date_trunc('minute', now()) - interval '1 minute' and k.erinnern_am <= date_trunc('minute', now())
       and exists (select 1 from public.push_geraete g where g.user_id = k.user_id)
  on conflict (user_id, art, bezug) do nothing;
  delete from public.push_warte where seit < now() - interval '1 day';
  if exists (select 1 from public.push_warte where ab <= now()) or not exists (select 1 from public.push_schluessel) then perform public.push_anstossen(); end if;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-mitteilungen') then perform cron.unschedule('gsra-mitteilungen'); end if;
  perform cron.schedule('gsra-mitteilungen', '* * * * *', 'select public.push_takt()');
end $$;

-- ---------------------------------------------------------
-- 6) Rechte (der Server hat in Supabase von Haus aus Zugriff)
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'push_stand', 'push_anmelden', 'push_abmelden', 'push_wahl_setzen', 'push_testen', 'push_ablehnen', 'push_ruhe', 'push_ziele', 'push_anstossen', 'push_nachricht',
      'push_anruf_stand', 'push_ruf', 'push_holen', 'push_ergebnis', 'push_schluessel_lesen', 'push_schluessel_legen', 'push_takt']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('push_stand', 'push_anmelden', 'push_abmelden', 'push_wahl_setzen', 'push_testen', 'push_ablehnen') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname = 'push_ablehnen' then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Mitteilungen 089' as pruefung,
       case when to_regprocedure('public.push_anmelden(text, text, text, text)') is not null and to_regprocedure('public.push_holen(integer)') is not null
             and exists (select 1 from pg_trigger where tgname = 'gsra_messages_push') and exists (select 1 from pg_trigger where tgname = 'gsra_anrufe_push')
             and exists (select 1 from pg_trigger where tgname = 'gsra_anruf_rufe_push')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Geräte und Schlüssel nur über Funktionen, Versand nur für den Server',
       case when not has_table_privilege('authenticated', 'public.push_geraete', 'select') and not has_table_privilege('anon', 'public.push_schluessel', 'select')
             and not has_table_privilege('authenticated', 'public.push_schluessel', 'select') and not has_table_privilege('authenticated', 'public.push_warte', 'select')
             and not has_function_privilege('authenticated', 'public.push_holen(integer)', 'execute') and not has_function_privilege('anon', 'public.push_anmelden(text, text, text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.push_schluessel_lesen()', 'execute') then 'ja' else 'NEIN' end
union all
select 'Zeitplan',
       case when not exists (select 1 from pg_extension where extname = 'pg_cron') or not exists (select 1 from pg_extension where extname = 'pg_net')
            then 'fehlt – pg_cron und pg_net unter Database → Extensions einschalten' else 'aktiv (jede Minute)' end;
