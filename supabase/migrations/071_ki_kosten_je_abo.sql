-- =========================================================
-- GSRA – 071: KI-Kosten je Abo fest begrenzt (Wunsch 23.12.: „auf jeden Fall nicht auf 0 € oder miese machen“)
-- =========================================================
-- Fund beim Rechnen: 070 zählt Anfragen, nicht Geld. Ein Dauernutzer konnte damit fast so viel kosten, wie er zahlt,
-- und ein kostenloses Konto hatte denselben Rahmen wie ein bezahltes. Dazu galt der Rahmen je Kalendermonat: Wer Mitte des
-- Monats ein Abo für einen Monat nimmt, hätte ihn zweimal bekommen.
--
-- Neu: Die Datenbank zählt die Kosten in US-Dollar, immer über die letzten 30 Tage, und kennt je Abo zwei Grenzen:
--  * gross_usd: bis hier antwortet bei Auswertungen das große Modell, danach das günstige (ohne Meldung),
--  * usd:       feste Obergrenze. Danach antwortet der eingebaute Renningenieur der App, der nichts kostet.
-- Teams haben zusätzlich einen gemeinsamen Rahmen, kostenlose Konten einen gemeinsamen Rahmen je Tag.
--
-- Die Beträge stehen in race_engineer_limits und lassen sich jederzeit ändern, zum Beispiel:
--   update public.race_engineer_limits set usd = 4.00, gross_usd = 2.80 where name = 'pole';
--
-- Reihenfolge egal: Bis die neue Server-Funktion „renningenieur“ eingespielt ist, rechnet die Datenbank mit
-- vorsichtigen Mindestkosten je Anfrage; danach mit den echten Kosten jeder Antwort.
-- Darf mehrfach laufen (geänderte Beträge bleiben stehen). Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Beträge je Abo
-- ---------------------------------------------------------
create table if not exists public.race_engineer_limits (
  name       text primary key check (name in ('paddock', 'pole', 'alliance', 'alliance_team', 'paddock_tag')),
  usd        numeric(8, 3) not null check (usd between 0 and 10000),
  gross_usd  numeric(8, 3) not null check (gross_usd >= 0 and gross_usd <= usd)
);
insert into public.race_engineer_limits (name, usd, gross_usd) values
  ('paddock',        0.50, 0.25),  -- kostenloses Konto: zum Kennenlernen
  ('pole',           3.60, 2.40),  -- eine Person mit Pole
  ('alliance',       3.60, 2.40),  -- eine Person im Team …
  ('alliance_team', 13.00, 8.60),  -- … und das ganze Team zusammen
  ('paddock_tag',    5.00, 3.00)   -- alle kostenlosen Konten zusammen je Tag
on conflict (name) do nothing;

-- ---------------------------------------------------------
-- 2) Kosten je Person und Tag
-- ---------------------------------------------------------
create table if not exists public.race_engineer_costs (
  user_id  uuid not null references auth.users(id) on delete cascade,
  tag      date not null,
  usd      numeric(10, 5) not null default 0 check (usd >= 0),
  primary key (user_id, tag)
);
alter table public.race_engineer_daily add column if not exists frei_usd numeric(12, 5) not null default 0;
-- Zu jeder Anfrage: was schon gebucht ist und ob die echten Kosten schon gemeldet wurden
alter table public.race_engineer_usage add column if not exists usd numeric(8, 5) not null default 0;
alter table public.race_engineer_usage add column if not exists abgerechnet boolean not null default false;

-- Niemand liest oder schreibt diese Tabellen direkt – nur die Funktionen unten
alter table public.race_engineer_limits enable row level security;
alter table public.race_engineer_costs enable row level security;
revoke all on public.race_engineer_limits from public, anon, authenticated;
revoke all on public.race_engineer_costs from public, anon, authenticated;
revoke all on public.race_engineer_daily from public, anon, authenticated;
revoke all on public.race_engineer_usage from public, anon, authenticated;

-- Kosten buchen (nur für die beiden Funktionen unten, für niemanden direkt aufrufbar)
create or replace function public.race_engineer_book(_user uuid, _usd numeric, _frei boolean)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.race_engineer_costs as c (user_id, tag, usd)
    values (_user, (now() at time zone 'utc')::date, _usd)
    on conflict (user_id, tag) do update set usd = c.usd + excluded.usd;
  insert into public.race_engineer_daily as d (tag, frei_usd)
    select (now() at time zone 'utc')::date, _usd where _frei
    on conflict (tag) do update set frei_usd = d.frei_usd + excluded.frei_usd;
$$;
revoke execute on function public.race_engineer_book(uuid, numeric, boolean) from public, anon, authenticated;

-- Welcher Rahmen gilt für diese Person? (Admins der Seite mindestens wie Pole)
create or replace function public.race_engineer_plan(_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when p.plan = 'paddock' and exists (select 1 from public.profiles x where x.id = _user and x.role = 'admin')
              then 'pole' else p.plan end
    from (select public.plan_of(_user) as plan) p;
$$;
revoke execute on function public.race_engineer_plan(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 3) Freigabe: wie in 070, dazu der Kostenrahmen in Geld
-- ---------------------------------------------------------
create or replace function public.race_engineer_turn(_art text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me     uuid := auth.uid();
  _monat  date := date_trunc('month', now())::date;
  _tag    date := (now() at time zone 'utc')::date;
  _s      record;
  _merk   jsonb;
  _tages  integer;
  _gross  boolean := false;
  _plan   text;
  _frei   boolean;
  _eigen  numeric;
  _team   numeric := 0;
  _heute  numeric := 0;
  _l      public.race_engineer_limits%rowtype;
  _lteam  public.race_engineer_limits%rowtype;
  _ltag   public.race_engineer_limits%rowtype;
  _usd    numeric;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _art is null or _art not in ('funk', 'nachbesprechung', 'frage', 'analyse', 'gedaechtnis') then raise exception 'Unbekannte Anfrage.'; end if;

  perform pg_advisory_xact_lock(hashtextextended('gsra-renningenieur:' || _me::text, 0));

  -- Verdichten erst, wenn es sich lohnt (zählt dann auch nicht)
  if _art = 'gedaechtnis' and (select count(*) from public.race_engineer_memory
                                where user_id = _me and quelle = 'renningenieur') < 10 then
    return jsonb_build_object('erlaubt', false, 'grund', 'nicht_noetig');
  end if;

  delete from public.race_engineer_usage where user_id = _me and created_at < now() - interval '2 days';
  delete from public.race_engineer_costs where user_id = _me and tag < _tag - 62;

  if (select count(*) from public.race_engineer_usage
       where user_id = _me and created_at > now() - interval '1 minute') >= 20 then
    return jsonb_build_object('erlaubt', false, 'grund', 'minute');
  end if;
  -- Tagesgrenzen je Art (Funk hat keine eigene – dort reichen Minute und Monat)
  _tages := case _art when 'nachbesprechung' then 30 when 'frage' then 300 when 'analyse' then 100 when 'gedaechtnis' then 5 else null end;
  if _tages is not null and (select count(*) from public.race_engineer_usage
       where user_id = _me and art = _art and created_at > now() - interval '1 day') >= _tages then
    return jsonb_build_object('erlaubt', false, 'grund', 'tag');
  end if;
  if coalesce((select anzahl from public.race_engineer_monthly where user_id = _me and monat = _monat), 0) >= 6000 then
    return jsonb_build_object('erlaubt', false, 'grund', 'monat');
  end if;

  -- Kostenrahmen (071): eigene Kosten der letzten 30 Tage, im Team dazu die Summe aller Mitglieder
  _plan := public.race_engineer_plan(_me);
  _frei := _plan = 'paddock';
  select * into _l from public.race_engineer_limits where name = _plan;
  select coalesce(sum(usd), 0) into _eigen from public.race_engineer_costs where user_id = _me and tag > _tag - 30;
  if _eigen >= coalesce(_l.usd, 0) then
    return jsonb_build_object('erlaubt', false, 'grund', 'monat');
  end if;
  if _plan = 'alliance' then
    select * into _lteam from public.race_engineer_limits where name = 'alliance_team';
    select coalesce(sum(c.usd), 0) into _team
      from public.race_engineer_costs c
     where c.tag > _tag - 30
       and c.user_id in (select m.user_id from public.team_members m
                          where m.team_id = (select t.team_id from public.team_members t where t.user_id = _me limit 1));
    if _team >= coalesce(_lteam.usd, 0) then
      return jsonb_build_object('erlaubt', false, 'grund', 'monat');
    end if;
  end if;
  -- Gemeinsame Notbremse nur für kostenlose Konten: Zahlende sind durch ihren eigenen Rahmen begrenzt
  if _frei then
    select * into _ltag from public.race_engineer_limits where name = 'paddock_tag';
    select coalesce((select frei_usd from public.race_engineer_daily where tag = _tag), 0) into _heute;
    if _heute >= coalesce(_ltag.usd, 0)
       or coalesce((select anzahl from public.race_engineer_daily where tag = _tag), 0) >= 100000 then
      return jsonb_build_object('erlaubt', false, 'grund', 'gesamt');
    end if;
  end if;

  -- Großes Modell nur für Auswertungen und nur im Rahmen – sonst antwortet das günstige Modell
  if _art in ('nachbesprechung', 'analyse', 'gedaechtnis') then
    _gross := _eigen < coalesce(_l.gross_usd, 0)
      and (_plan <> 'alliance' or _team < coalesce(_lteam.gross_usd, 0))
      and (not _frei or (_heute < coalesce(_ltag.gross_usd, 0)
           and coalesce((select gross from public.race_engineer_daily where tag = _tag), 0) < 4000))
      and coalesce((select gross from public.race_engineer_monthly where user_id = _me and monat = _monat), 0) < 150
      and (select count(*) from public.race_engineer_usage
            where user_id = _me and art in ('nachbesprechung', 'analyse', 'gedaechtnis')
              and created_at > now() - interval '1 day') < 25;
  end if;

  -- Vorsichtig vorab buchen; race_engineer_cost trägt nach, was die Antwort wirklich mehr gekostet hat
  _usd := case when _gross then 0.015 when _art = 'funk' then 0.0005 when _art = 'frage' then 0.001 else 0.002 end;
  insert into public.race_engineer_usage (user_id, art, usd) values (_me, _art, _usd);
  perform public.race_engineer_book(_me, _usd, _frei);
  insert into public.race_engineer_monthly as m (user_id, monat, anzahl, gross) values (_me, _monat, 1, _gross::integer)
    on conflict (user_id, monat) do update set anzahl = m.anzahl + 1, gross = m.gross + excluded.gross;
  insert into public.race_engineer_daily as d (tag, anzahl, gross) values (_tag, 1, _gross::integer)
    on conflict (tag) do update set anzahl = d.anzahl + 1, gross = d.gross + excluded.gross;

  select name, rufname, art, gespraechig, stimme, sprache, themen into _s
    from public.race_engineer_settings where user_id = _me;
  -- Für das Verdichten alle Einträge mit Herkunft, sonst die neuesten 20
  select coalesce(jsonb_agg(jsonb_build_object('art', g.art, 'text', g.text, 'quelle', g.quelle) order by g.created_at desc), '[]'::jsonb) into _merk
    from (select art, text, quelle, created_at from public.race_engineer_memory
           where user_id = _me order by created_at desc
           limit case when _art = 'gedaechtnis' then 100 else 20 end) g;

  return jsonb_build_object(
    'erlaubt', true,
    'gross', _gross,
    'einstellungen', jsonb_build_object(
      'name', coalesce(_s.name, 'Kim'), 'rufname', _s.rufname, 'art', coalesce(_s.art, 'kumpel'),
      'gespraechig', coalesce(_s.gespraechig, 'normal'), 'stimme', coalesce(_s.stimme, 'ruhig'),
      'sprache', coalesce(_s.sprache, 'de'), 'themen', coalesce(_s.themen, '{}'::jsonb)),
    'gedaechtnis', _merk);
end;
$$;
revoke execute on function public.race_engineer_turn(text) from public, anon;
grant execute on function public.race_engineer_turn(text) to authenticated;

-- ---------------------------------------------------------
-- 4) Echte Kosten einer Antwort nachtragen (ruft die Server-Funktion mit der Anmeldung der Person auf)
--    Kann nur erhöhen, nur einmal je Anfrage und nur kurz danach: Wer sie selbst aufruft, schadet nur sich selbst.
-- ---------------------------------------------------------
create or replace function public.race_engineer_cost(_art text, _usd numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _z   record;
  _neu numeric;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if _usd is null or _usd < 0 then raise exception 'Ungültiger Betrag.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-renningenieur:' || _me::text, 0));
  -- älteste offene Anfrage dieser Art: Antworten kommen in der Reihenfolge der Fragen
  select id, usd into _z from public.race_engineer_usage
   where user_id = _me and art = _art and not abgerechnet and created_at > now() - interval '3 minutes'
   order by created_at, id limit 1 for update;
  if _z.id is null then return; end if;
  _neu := least(_usd, 0.5);
  update public.race_engineer_usage set abgerechnet = true, usd = greatest(usd, _neu) where id = _z.id;
  if _neu > _z.usd then
    perform public.race_engineer_book(_me, _neu - _z.usd, public.race_engineer_plan(_me) = 'paddock');
  end if;
end;
$$;
revoke execute on function public.race_engineer_cost(text, numeric) from public, anon;
grant execute on function public.race_engineer_cost(text, numeric) to authenticated;

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Kosten je Abo 071' as pruefung,
       case when pg_get_functiondef('public.race_engineer_turn(text)'::regprocedure) like '%race_engineer_limits%'
             and to_regprocedure('public.race_engineer_cost(text, numeric)') is not null
             and (select count(*) from public.race_engineer_limits) = 5
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Beträge und Kosten für niemanden direkt lesbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.race_engineer_limits', 'select')
             and not has_table_privilege('authenticated', 'public.race_engineer_costs', 'select')
             and not has_table_privilege('authenticated', 'public.race_engineer_costs', 'update')
             and not has_function_privilege('anon', 'public.race_engineer_turn(text)', 'execute')
             and not has_function_privilege('anon', 'public.race_engineer_cost(text, numeric)', 'execute')
             and not has_function_privilege('authenticated', 'public.race_engineer_book(uuid, numeric, boolean)', 'execute')
             and not has_function_privilege('authenticated', 'public.race_engineer_plan(uuid)', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Rahmen in US-Dollar für 30 Tage: ' || string_agg(name || ' ' || usd, ', ' order by name), 'ja'
  from public.race_engineer_limits;
