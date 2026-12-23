-- =========================================================
-- GSRA – 072: Abos neu geordnet und Dateien im Messenger begrenzt (Entscheidung 23.12.)
-- =========================================================
--  * Alliance gilt für höchstens 7 statt 10 Personen. Wer schon mehr im Team hat, behält alle.
--  * Dateien im Messenger: Bisher gab es nur eine Grenze je Datei (50 MB), aber keine je Tag. Ein einziges Konto konnte
--    damit beliebig viele Videos verschicken und hohe Kosten für Speicher und Datenverkehr verursachen.
--    Jetzt gibt es je Abo eine Menge pro Tag und pro 30 Tagen. Im Alltag merkt das niemand.
--  * KI-Renningenieur: In Pole und Alliance zum Kennenlernen; voll kommt er mit den späteren Plus-Abos.
--    Admins der Seite haben schon jetzt den vollen Rahmen.
--
-- Alle Beträge lassen sich jederzeit ändern, zum Beispiel:
--   update public.chat_file_limits set monat_mb = 2000 where name = 'paddock';
--   update public.race_engineer_limits set usd = 2.00, gross_usd = 1.20 where name = 'pole';
-- Voraussetzung: 071. Darf mehrfach laufen (geänderte Beträge bleiben stehen). Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Alliance: höchstens 7 Personen (sonst wie in 012)
-- ---------------------------------------------------------
create or replace function public.team_insert_member(_team uuid, _target uuid, _self boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (select 1 from public.team_members where team_id = _team and user_id = _target) then
    raise exception '%', case when _self then 'Du bist bereits in diesem Team.' else 'Diese Person ist bereits in eurem Team.' end;
  end if;
  if public.plan_of(_target) = 'alliance' then
    raise exception '%', case when _self then 'Du bist bereits Mitglied eines anderen Teams. Verlasse es zuerst.'
                              else 'Diese Person ist bereits Mitglied eines Teams.' end;
  end if;
  if exists (select 1 from public.user_plans p where p.user_id = _target and p.status in ('active', 'trialing', 'past_due')
             and not p.cancel_at_period_end and (p.current_period_end is null or p.current_period_end > now())) then
    raise exception '%', case when _self then 'Du hast ein eigenes Pole-Abo. Kündige es zuerst unter „Abo verwalten“, damit du nicht doppelt zahlst.'
                              else 'Diese Person hat ein eigenes Pole-Abo. Sie sollte es zuerst kündigen, damit sie nicht doppelt zahlt.' end;
  end if;
  -- Mitgliedschaft in einem beendeten Team zählt nicht mehr
  delete from public.team_members where user_id = _target;
  perform pg_advisory_xact_lock(hashtext('gsra_team:' || _team::text));
  if (select count(*) from public.team_members where team_id = _team) >= 7 then
    raise exception 'Das Team ist voll – das Alliance-Abo gilt für höchstens 7 Personen.';
  end if;
  insert into public.team_members (team_id, user_id) values (_team, _target);
end;
$$;
revoke execute on function public.team_insert_member(uuid, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 2) Dateien im Messenger: Menge je Abo
-- ---------------------------------------------------------
create table if not exists public.chat_file_limits (
  name      text primary key check (name in ('paddock', 'pole', 'alliance', 'alliance_team')),
  tag_mb    integer not null check (tag_mb between 1 and 1000000),
  monat_mb  integer not null check (monat_mb >= tag_mb and monat_mb <= 10000000)
);
insert into public.chat_file_limits (name, tag_mb, monat_mb) values
  ('paddock',        200,  1000),
  ('pole',          1000,  3000),
  ('alliance',      1000,  3000),   -- eine Person im Team …
  ('alliance_team', 3000, 10000)    -- … und das ganze Team zusammen
on conflict (name) do nothing;
alter table public.chat_file_limits enable row level security;
revoke all on public.chat_file_limits from public, anon, authenticated;

-- Wie viele Bytes hat diese Person seit … hochgeladen? Gezählt wird, was wirklich im Speicher liegt
-- (<Chat-ID>/<Nutzer-ID>/<Datei>), je eigenem Chat über den Namens-Index statt über den ganzen Speicher.
create or replace function public.chat_upload_bytes(_user uuid, _seit timestamptz)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::numeric else 0 end), 0)
    from (select c.id from public.chats c where c.user1_id = _user or c.user2_id = _user
          union
          select m.chat_id from public.chat_members m where m.user_id = _user
          union
          select c.id from public.chats c where c.title = 'GSRA Official / Community Forum') k
    join storage.objects o
      on o.bucket_id = 'chat_attachments'
     and o.name collate "C" >= k.id::text || '/' || _user::text || '/'
     and o.name collate "C" <  k.id::text || '/' || _user::text || '0'   -- „0“ folgt direkt auf „/“
   where o.created_at > _seit;
$$;
revoke execute on function public.chat_upload_bytes(uuid, timestamptz) from public, anon, authenticated;

-- Darf ich gerade noch Dateien senden? Leer = ja, sonst der Grund: „tag“ oder „monat“
create or replace function public.chat_upload_block()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _plan  text;
  _l     public.chat_file_limits%rowtype;
  _team  uuid;
  _tag   numeric;
  _monat numeric;
begin
  if _me is null then return 'tag'; end if;
  _plan := public.plan_of(_me);
  select * into _l from public.chat_file_limits where name = _plan;
  if _l.name is null then return null; end if;
  _tag := public.chat_upload_bytes(_me, now() - interval '1 day');
  if _tag >= _l.tag_mb * 1048576.0 then return 'tag'; end if;
  _monat := public.chat_upload_bytes(_me, now() - interval '30 days');
  if _monat >= _l.monat_mb * 1048576.0 then return 'monat'; end if;
  if _plan = 'alliance' then
    select team_id into _team from public.team_members where user_id = _me;
    select * into _l from public.chat_file_limits where name = 'alliance_team';
    if _team is not null and _l.name is not null then
      select coalesce(sum(public.chat_upload_bytes(m.user_id, now() - interval '30 days')), 0) into _monat
        from public.team_members m where m.team_id = _team;
      if _monat >= _l.monat_mb * 1048576.0 then return 'monat'; end if;
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.chat_upload_block() from public, anon;
grant execute on function public.chat_upload_block() to authenticated;

-- Hochladen: wie in 032, dazu die Menge
create or replace function public.chat_attachment_upload_allowed(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _parts text[] := string_to_array(coalesce(_name, ''), '/');
begin
  if auth.uid() is null or public.is_banned() then return false; end if;
  if coalesce(array_length(_parts, 1), 0) <> 3 or _parts[2] <> auth.uid()::text or coalesce(_parts[3], '') = '' then return false; end if;
  if _parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.can_post_in_chat(_parts[1]::uuid) and public.chat_upload_block() is null;
end;
$$;
revoke execute on function public.chat_attachment_upload_allowed(text) from public, anon;
grant execute on function public.chat_attachment_upload_allowed(text) to authenticated;

-- ---------------------------------------------------------
-- 3) KI-Renningenieur: Kennenlernen in Pole und Alliance, voller Rahmen für die späteren Plus-Abos
-- ---------------------------------------------------------
alter table public.race_engineer_limits drop constraint if exists race_engineer_limits_name_check;
alter table public.race_engineer_limits add constraint race_engineer_limits_name_check
  check (name in ('paddock', 'pole', 'alliance', 'alliance_team', 'pole_plus', 'paddock_tag'));
insert into public.race_engineer_limits (name, usd, gross_usd) values ('pole_plus', 6.00, 4.00) on conflict (name) do nothing;
-- nur, wenn noch die Beträge aus 071 gelten – selbst geänderte bleiben stehen
update public.race_engineer_limits set usd = 1.00, gross_usd = 0.60 where name in ('pole', 'alliance') and usd = 3.60 and gross_usd = 2.40;
update public.race_engineer_limits set usd = 4.00, gross_usd = 2.40 where name = 'alliance_team' and usd = 13.00 and gross_usd = 8.60;

-- Welcher Rahmen gilt für diese Person? Admins der Seite testen mit dem vollen Rahmen – auch wenn sie ein Abo haben
create or replace function public.race_engineer_plan(_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when exists (select 1 from public.profiles x where x.id = _user and x.role = 'admin') then 'pole_plus'
              else public.plan_of(_user) end;
$$;
revoke execute on function public.race_engineer_plan(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Abos und Dateigrenzen 072' as pruefung,
       case when pg_get_functiondef('public.team_insert_member(uuid, uuid, boolean)'::regprocedure) like '%höchstens 7 Personen%'
             and pg_get_functiondef('public.chat_attachment_upload_allowed(text)'::regprocedure) like '%chat_upload_block%'
             and (select count(*) from public.chat_file_limits) = 4
             and exists (select 1 from public.race_engineer_limits where name = 'pole_plus')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Grenzen für niemanden direkt lesbar oder änderbar',
       case when not has_table_privilege('authenticated', 'public.chat_file_limits', 'select')
             and not has_table_privilege('authenticated', 'public.chat_file_limits', 'update')
             and not has_function_privilege('authenticated', 'public.chat_upload_bytes(uuid, timestamptz)', 'execute')
             and not has_function_privilege('anon', 'public.chat_upload_block()', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Dateien je Tag / 30 Tage in MB: ' || string_agg(name || ' ' || tag_mb || ' / ' || monat_mb, ', ' order by name), 'ja'
  from public.chat_file_limits;
