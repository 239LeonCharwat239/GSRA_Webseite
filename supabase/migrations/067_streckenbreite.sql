-- =========================================================
-- GSRA – 067: Streckenbreite je Stelle in den gemeinsamen Streckenprofilen (Fund 04.12.)
-- =========================================================
-- „In Monza fahre ich in 3D plötzlich auf der Wiese, war aber auf Asphalt … die Breite muss variieren (Monza eng,
-- Baku breit).“ Bisher hatte ein Streckenprofil EINE Breite. Die App misst jetzt die halbe Breite an jeder der
-- 1001 Stellen – aus den echten Fahrlinien und dem Belag, den iRacing unter dem Auto meldet (Asphalt, Randstein,
-- neben der Strecke). Hier wird diese Breite mitgeteilt und gemeinsam gebildet:
--  * neue Spalte „halbe“ (1001 Werte, Meter) in Beiträgen und gemeinsamem Profil; leer bei älteren Beiträgen
--  * track_profile_breiten_setzen: nur zum EIGENEN, gerade geteilten Beitrag (höchstens 10 Minuten nach dem Teilen,
--    einmal je Teilen) – damit gelten die Grenzen von track_profile_add (10 je Strecke und Tag, 30 je Tag) auch hier
--  * gemeinsame Breite = je Stelle der MEDIAN der letzten 25 Beiträge, die eine Breite haben
--  * track_profile_breiten: lesen für Angemeldete, nicht Gesperrte (ohne Angabe, wer beigetragen hat)
--  * Prüfung: genau 1001 endliche Werte zwischen 2 und 25 m; alles andere wird abgelehnt
-- Bestehende Funktionen behalten ihre Form (ältere App-Fassungen laufen weiter). Setzt 065 voraus.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

alter table public.track_profile_contributions add column if not exists halbe real[];
alter table public.track_profiles add column if not exists halbe real[];
alter table public.track_profile_contributions drop constraint if exists track_profile_contributions_halbe_check;
alter table public.track_profile_contributions add constraint track_profile_contributions_halbe_check
  check (halbe is null or (array_ndims(halbe) = 1 and array_length(halbe, 1) = 1001));
alter table public.track_profiles drop constraint if exists track_profiles_halbe_check;
alter table public.track_profiles add constraint track_profiles_halbe_check
  check (halbe is null or (array_ndims(halbe) = 1 and array_length(halbe, 1) = 1001));

-- ---------------------------------------------------------
-- Neu geteilt (track_profile_add ersetzt den eigenen Beitrag): die alte Breite gehört nicht mehr dazu
-- ---------------------------------------------------------
create or replace function public.track_profile_halbe_zuruecksetzen()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.updated_at is distinct from old.updated_at and new.halbe is not distinct from old.halbe then
    new.halbe := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.track_profile_halbe_zuruecksetzen() from public, anon, authenticated;
drop trigger if exists track_profile_halbe_zuruecksetzen on public.track_profile_contributions;
create trigger track_profile_halbe_zuruecksetzen
  before update on public.track_profile_contributions
  for each row execute function public.track_profile_halbe_zuruecksetzen();

-- ---------------------------------------------------------
-- Gemeinsames Profil neu berechnen (wie 065, jetzt mit Breite je Stelle)
-- ---------------------------------------------------------
create or replace function public.track_profile_neu_berechnen(_strecke text, _variante text,
  _lat0 double precision default null, _lon0 double precision default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _n integer;
  _alle integer;
  _runden integer;
  _schwelle integer;
  _x real[]; _y real[]; _z real[];
  _halbe real[];
  _laenge real; _breite real;
  _fl jsonb;
begin
  select count(*)::integer, coalesce(sum(runden), 0)::integer into _alle, _runden
    from public.track_profile_contributions where strecke = _strecke and variante = _variante;
  if _alle = 0 then
    delete from public.track_profiles where strecke = _strecke and variante = _variante;
    return;
  end if;
  if _lat0 is null or _lon0 is null then
    select ursprung_lat, ursprung_lon into _lat0, _lon0 from public.track_profiles where strecke = _strecke and variante = _variante;
    if _lat0 is null then return; end if;
  end if;
  _n := least(_alle, 25);
  _schwelle := case when _n <= 3 then 1 else 2 end;

  with b as (
    select c.* from public.track_profile_contributions c
     where c.strecke = _strecke and c.variante = _variante
     order by c.updated_at desc, c.id limit 25)
  select array_agg(m.mx order by m.i), array_agg(m.my order by m.i), array_agg(m.mz order by m.i)
    into _x, _y, _z
    from (select u.i,
                 (percentile_cont(0.5) within group (order by u.x))::real as mx,
                 (percentile_cont(0.5) within group (order by u.y))::real as my,
                 (percentile_cont(0.5) within group (order by u.z))::real as mz
            from b, unnest(b.x, b.y, b.z) with ordinality as u(x, y, z, i)
           group by u.i) m;

  -- Breite je Stelle: Median der Beiträge (der letzten 25), die eine Breite mitgeschickt haben
  with b as (
    select c.halbe from public.track_profile_contributions c
     where c.strecke = _strecke and c.variante = _variante and c.halbe is not null
     order by c.updated_at desc, c.id limit 25),
  h as (
    select u.i, (percentile_cont(0.5) within group (order by u.w))::real as mw
      from b, unnest(b.halbe) with ordinality as u(w, i)
     group by u.i)
  select case when count(*) = 1001 then array_agg(h.mw order by h.i) end into _halbe from h;

  with b as (
    select c.* from public.track_profile_contributions c
     where c.strecke = _strecke and c.variante = _variante
     order by c.updated_at desc, c.id limit 25)
  select (percentile_cont(0.5) within group (order by b.laenge_m))::real, (percentile_cont(0.5) within group (order by b.breite))::real
    into _laenge, _breite from b;

  -- Randsteine: je Tausendstel der Runde zählen, wie viele Beiträge dort einen sahen (je Art und Seite);
  -- zusammenhängende Stellen mit genug Stimmen werden wieder zu Abschnitten
  with b as (
    select c.id, c.flaechen from public.track_profile_contributions c
     where c.strecke = _strecke and c.variante = _variante
     order by c.updated_at desc, c.id limit 25),
  seg as (
    select b.id, f ->> 'art' as art, (f ->> 'seite')::integer as seite, (f ->> 'von')::float8 as von, (f ->> 'bis')::float8 as bis
      from b, jsonb_array_elements(b.flaechen) f),
  zellen as (
    select s.art, s.seite, g.i, count(distinct s.id) as stimmen
      from seg s join generate_series(0, 999) g(i)
        on g.i >= floor(s.von * 1000) and g.i <= least(999, floor(s.bis * 1000))
     group by s.art, s.seite, g.i),
  gut as (
    select art, seite, i, i - row_number() over (partition by art, seite order by i) as gruppe
      from zellen where stimmen >= _schwelle),
  inseln as (
    select art, seite, min(i) as a, max(i) as e from gut group by art, seite, gruppe order by min(i) limit 400)
  select coalesce(jsonb_agg(jsonb_build_object('art', art, 'seite', seite, 'von', round(a / 1000.0, 3), 'bis', round((e + 1) / 1000.0, 3)) order by a), '[]'::jsonb)
    into _fl from inseln;

  insert into public.track_profiles as t (strecke, variante, ursprung_lat, ursprung_lon, laenge_m, breite, x, y, z, halbe, flaechen, beitraege, runden, updated_at)
  values (_strecke, _variante, _lat0, _lon0, _laenge, _breite, _x, _y, _z, _halbe, _fl, _alle, _runden, now())
  on conflict (strecke, variante) do update
    set laenge_m = excluded.laenge_m, breite = excluded.breite, x = excluded.x, y = excluded.y, z = excluded.z, halbe = excluded.halbe,
        flaechen = excluded.flaechen, beitraege = excluded.beitraege, runden = excluded.runden, updated_at = now();
end;
$$;
revoke execute on function public.track_profile_neu_berechnen(text, text, double precision, double precision) from public, anon, authenticated;

-- ---------------------------------------------------------
-- Breite zum eigenen, gerade geteilten Beitrag hinzufügen (einmal je Teilen, höchstens 10 Minuten danach)
-- ---------------------------------------------------------
create or replace function public.track_profile_breiten_setzen(_strecke text, _laenge_m real, _halbe real[])
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _str text := left(btrim(regexp_replace(coalesce(_strecke, ''), '[[:cntrl:]]', ' ', 'g')), 120);
  _c   record;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _laenge_m is null or _laenge_m = 'NaN'::real or _laenge_m < 300 or _laenge_m > 30000 then raise exception 'Die Streckenlänge ist nicht plausibel.'; end if;
  if not public.track_profile_reihe_ok(_halbe, 2, 25) then
    raise exception 'Die Streckenbreiten sind ungültig (genau 1001 Werte zwischen 2 und 25 m).';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-streckenprofil:' || _str, 0));
  select id, variante, halbe, updated_at into _c from public.track_profile_contributions
   where user_id = _me and strecke = _str and abs(laenge_m - _laenge_m) <= laenge_m * 0.03
   order by abs(laenge_m - _laenge_m) limit 1;
  if not found then raise exception 'Bitte teile zuerst das Streckenprofil.'; end if;
  if _c.halbe is not null or _c.updated_at < now() - interval '10 minutes' then
    raise exception 'Die Breiten gehören zum Teilen – bitte das Streckenprofil neu teilen.';
  end if;
  update public.track_profile_contributions set halbe = _halbe where id = _c.id;
  perform public.track_profile_neu_berechnen(_str, _c.variante);
  return true;
end;
$$;
revoke execute on function public.track_profile_breiten_setzen(text, real, real[]) from public, anon;
grant execute on function public.track_profile_breiten_setzen(text, real, real[]) to authenticated;

-- ---------------------------------------------------------
-- Lesen: Breite je Stelle des gemeinsamen Profils (null, solange niemand eine geschickt hat)
-- ---------------------------------------------------------
create or replace function public.track_profile_breiten(_strecke text, _variante text)
returns real[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return (select t.halbe from public.track_profiles t
           where t.strecke = left(btrim(coalesce(_strecke, '')), 120) and t.variante = left(btrim(coalesce(_variante, '')), 80));
end;
$$;
revoke execute on function public.track_profile_breiten(text, text) from public, anon;
grant execute on function public.track_profile_breiten(text, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Streckenbreite 067' as pruefung,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'track_profiles' and column_name = 'halbe')
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'track_profile_contributions' and column_name = 'halbe')
             and to_regprocedure('public.track_profile_breiten_setzen(text, real, real[])') is not null
             and to_regprocedure('public.track_profile_breiten(text, text)') is not null
             and position('_halbe' in pg_get_functiondef('public.track_profile_neu_berechnen(text, text, double precision, double precision)'::regprocedure)) > 0
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ausgeschlossen',
       case when not has_function_privilege('anon', 'public.track_profile_breiten_setzen(text, real, real[])', 'execute')
             and not has_function_privilege('anon', 'public.track_profile_breiten(text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.track_profile_neu_berechnen(text, text, double precision, double precision)', 'execute')
             and not has_table_privilege('authenticated', 'public.track_profiles', 'select') then 'ja' else 'NEIN' end;
