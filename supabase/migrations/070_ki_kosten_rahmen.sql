-- =========================================================
-- GSRA – 070: Kostenrahmen für den KI-Renningenieur (Wunsch 22.12.: „relativ günstig, aber extrem gut“)
-- =========================================================
-- Fund bei der Durchsicht: Die Grenzen aus 052/062 zählen jede Anfrage gleich. Eine große Auswertung (Analyse,
-- Nachbesprechung, Gedächtnis) kostet aber rund zwanzigmal so viel wie ein Funkspruch. Eine einzige Person hätte so bis zu
-- 135 große Auswertungen am Tag auslösen können (etwa 4 US-Dollar), alle zusammen bis zu 100.000.
--
-- Neu: race_engineer_turn sagt bei jeder Freigabe dazu, ob das große Modell benutzt werden darf („gross“):
--  * je Person bis 150 große Auswertungen im Monat und 25 am Tag,
--  * alle zusammen bis 4.000 am Tag (Notbremse gegen Missbrauch mit vielen Konten).
-- Darüber wird NICHTS abgelehnt und nichts angezeigt: Dieselbe Frage beantwortet dann das schnelle, günstige Modell.
-- Funk und Rückfragen nutzen immer das günstige Modell und zählen hier nicht mit. Alle bisherigen Grenzen bleiben.
--
-- Reihenfolge egal: Ohne die neue Server-Funktion „renningenieur“ wird „gross“ einfach nicht beachtet; ohne dieses Skript
-- arbeitet die neue Server-Funktion wie bisher.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

alter table public.race_engineer_monthly add column if not exists gross integer not null default 0;
alter table public.race_engineer_daily add column if not exists gross integer not null default 0;
alter table public.race_engineer_monthly drop constraint if exists race_engineer_monthly_gross_check;
alter table public.race_engineer_monthly add constraint race_engineer_monthly_gross_check check (gross >= 0);
alter table public.race_engineer_daily drop constraint if exists race_engineer_daily_gross_check;
alter table public.race_engineer_daily add constraint race_engineer_daily_gross_check check (gross >= 0);

-- Weiterhin liest oder schreibt niemand diese Tabellen direkt – nur die Funktion unten
revoke all on public.race_engineer_monthly from public, anon, authenticated;
revoke all on public.race_engineer_daily from public, anon, authenticated;

-- Wie in 062, dazu nur der Kostenrahmen (_gross)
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
  if coalesce((select anzahl from public.race_engineer_daily where tag = _tag), 0) >= 100000 then
    return jsonb_build_object('erlaubt', false, 'grund', 'gesamt');
  end if;

  -- Kostenrahmen (070): großes Modell nur für Auswertungen und nur im Rahmen – sonst antwortet das günstige Modell
  if _art in ('nachbesprechung', 'analyse', 'gedaechtnis') then
    _gross := coalesce((select gross from public.race_engineer_monthly where user_id = _me and monat = _monat), 0) < 150
      and (select count(*) from public.race_engineer_usage
            where user_id = _me and art in ('nachbesprechung', 'analyse', 'gedaechtnis')
              and created_at > now() - interval '1 day') < 25
      and coalesce((select gross from public.race_engineer_daily where tag = _tag), 0) < 4000;
  end if;

  insert into public.race_engineer_usage (user_id, art) values (_me, _art);
  insert into public.race_engineer_monthly as m (user_id, monat, anzahl, gross) values (_me, _monat, 1, _gross::integer)
    on conflict (user_id, monat) do update set anzahl = m.anzahl + 1, gross = m.gross + excluded.gross;
  insert into public.race_engineer_daily as d (tag, anzahl, gross) values (_tag, 1, _gross::integer)
    on conflict (tag) do update set anzahl = d.anzahl + 1, gross = d.gross + excluded.gross;

  select name, rufname, art, gespraechig, stimme, sprache, themen into _s
    from public.race_engineer_settings where user_id = _me;
  -- Für das Verdichten alle Einträge mit Herkunft, sonst die neuesten 20 (wie bisher, jetzt mit Herkunft)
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
-- Kontrolle
-- ---------------------------------------------------------
select 'Kostenrahmen KI 070' as pruefung,
       case when pg_get_functiondef('public.race_engineer_turn(text)'::regprocedure) like '%_gross%'
             and pg_get_functiondef('public.race_engineer_turn(text)'::regprocedure) like '%nicht_noetig%'
             and (select count(*) from information_schema.columns
                   where table_schema = 'public' and column_name = 'gross'
                     and table_name in ('race_engineer_monthly', 'race_engineer_daily')) = 2
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ausgeschlossen, Zähler für niemanden direkt lesbar',
       case when not has_function_privilege('anon', 'public.race_engineer_turn(text)', 'execute')
             and not has_table_privilege('authenticated', 'public.race_engineer_monthly', 'select')
             and not has_table_privilege('authenticated', 'public.race_engineer_monthly', 'update')
             and not has_table_privilege('authenticated', 'public.race_engineer_daily', 'select')
            then 'ja' else 'NEIN' end;
