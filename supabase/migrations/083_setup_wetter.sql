-- GSRA 083: Setups nach Wetter, weitere Simulationen (Wunsch 29.12.)
-- 1) Setups haben eine Wetterstufe (trocken, kuehl, heiss, feucht, nass, regen, schnee); bisherige „Nass“-Setups werden übernommen
-- 2) Vier weitere Simulationen: Project Motor Racing, Gran Turismo 7, Forza Motorsport, Assetto Corsa Rally (Werte oder Bilder)
-- 3) Längengrenzen für die Texte eines Setups (bisher konnte die Schnittstelle beliebig lange Texte annehmen)
-- Darf mehrfach ausgeführt werden. Endet mit einer Kontrolle: überall „bereit“ oder „ja“.

alter table public.setups add column if not exists wetter text;
alter table public.setups add column if not exists setup_type text;
alter table public.setups add column if not exists description text;

update public.setups set wetter = 'nass' where wetter is null and setup_type = 'Nass';

alter table public.setups drop constraint if exists setups_wetter_check;
alter table public.setups add constraint setups_wetter_check
  check (wetter is null or wetter in ('trocken', 'kuehl', 'heiss', 'feucht', 'nass', 'regen', 'schnee'));

-- „not valid“: gilt ab sofort für Neues und Geändertes; alte Zeilen blockieren das Einspielen nicht
alter table public.setups drop constraint if exists setups_laengen_check;
alter table public.setups add constraint setups_laengen_check
  check (coalesce(char_length(car_model), 0) <= 160 and coalesce(char_length(track_name), 0) <= 260
     and coalesce(char_length(description), 0) <= 1000 and coalesce(char_length(setup_type), 0) <= 40
     and coalesce(char_length(simulation), 0) <= 60 and coalesce(char_length(file_name), 0) <= 260) not valid;

create or replace function public.setup_allowed_ext(_sim text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case _sim
    when 'iRacing' then 'sto'
    when 'ACC' then 'json'
    when 'Assetto Corsa' then 'ini'
    when 'Assetto Corsa EVO' then 'ini'
    when 'Le Mans Ultimate' then 'svm'
    when 'rFactor 2' then 'svm'
    when 'Automobilista 2' then 'svm'
    when 'RaceRoom' then 'usr'
    when 'Rennsport' then 'json'
    when 'BeamNG.drive' then 'pc'
    when 'Richard Burns Rally' then 'ini'
    when 'F1 23' then ''
    when 'F1 24' then ''
    when 'F1 25' then ''
    when 'F1 26' then ''
    when 'EA SPORTS WRC' then ''
    when 'DiRT Rally 2.0' then ''
    when 'Project Motor Racing' then ''
    when 'Gran Turismo 7' then ''
    when 'Forza Motorsport' then ''
    when 'Assetto Corsa Rally' then ''
    else null
  end;
$$;

-- Kontrolle
select '083 Wetter und Simulationen' as pruefung,
  case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'setups' and column_name = 'wetter')
        and exists (select 1 from pg_constraint where conname = 'setups_wetter_check')
        and exists (select 1 from pg_constraint where conname = 'setups_laengen_check')
        and public.setup_allowed_ext('Gran Turismo 7') = '' and public.setup_allowed_ext('iRacing') = 'sto'
       then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Nasse Setups übernommen',
  case when not exists (select 1 from public.setups where setup_type = 'Nass' and wetter is null) then 'ja' else 'NEIN' end;
