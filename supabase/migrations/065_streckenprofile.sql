-- =========================================================
-- GSRA – 065: Gemeinsame Streckenprofile (Wunsch 04.12.)
-- =========================================================
-- „Monza fährt jeden Tag eine Riesenmenge Leute – nach ein paar Monaten sollen die Randsteine einfach für alle da sein,
-- genauso wie die Referenzrunden.“ Die App baut aus .ibt-Dateien ein Streckenprofil (Mitte mit Höhenmetern, Breite,
-- Randsteine mit Seite). Jede Person teilt hier ihr Profil einer Strecke; daraus entsteht EIN gemeinsames Profil, das
-- alle Angemeldeten in der 3D-Ansicht sehen – auch ohne eigene .ibt-Datei.
--  * Varianten unter demselben Namen (z. B. Grand Prix / Junior) erkennt der Server an der Länge (±3 % = dieselbe),
--    höchstens 5 je Name – niemand muss den Namen der Variante kennen (auch nicht, wer nur Runden ohne .ibt-Datei hat).
--  * Je Person, Strecke und Variante genau ein Beitrag (neuer ersetzt den alten). Gespeichert wird nur das Profil der
--    Strecke – keine Fahrlinie, keine Zeiten, keine Pedale. Die Antwort verrät nie, wer beigetragen hat.
--  * Gemeinsames Profil = je Rasterpunkt der MEDIAN der letzten 25 Beiträge (ein Ausreißer verschiebt nichts);
--    Randsteine per Abstimmung (bis 3 Beiträge reicht einer, danach müssen ihn mindestens 2 gesehen haben).
--  * Koordinaten: Meter um einen Ursprung (GPS). Der erste Beitrag legt den Ursprung fest, spätere werden auf ihn
--    umgerechnet (genau, nicht geschätzt).
--  * Strenge Prüfung: genau 1001 Punkte je Reihe, alle endlich, im Bereich; Runde geschlossen; keine Sprünge;
--    Länge passt; Breite 6–20 m; höchstens 400 Randstein-Abschnitte mit bekannten Werten (alles andere wird verworfen);
--    Ursprung höchstens 20 km vom gemeinsamen entfernt; ab 3 Beiträgen muss das Profil zur gemeinsamen Strecke passen
--    (mittlere Abweichung höchstens 30 m, Länge ±5 %).
--  * Grenzen gegen Spam: je Strecke höchstens 10 Beiträge am Tag, insgesamt höchstens 30 am Tag je Person;
--    je Strecke bleiben die 40 neuesten Beiträge gespeichert.
--  * Eigener Beitrag jederzeit löschbar; wird ein Konto gelöscht, verschwinden seine Beiträge und das gemeinsame Profil
--    wird neu berechnet. Admins (mit Zwei-Faktor) können eine Strecke zurücksetzen (mit Protokoll, ohne Namen).
--  * Tabellen für niemanden direkt les- oder beschreibbar; lesen nur angemeldet und nicht gesperrt.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

create table if not exists public.track_profile_contributions (
  id          uuid primary key default gen_random_uuid(),
  sim         text not null default 'iRacing',
  strecke     text not null,
  variante    text not null default '',
  user_id     uuid not null references auth.users(id) on delete cascade,
  laenge_m    real not null,
  breite      real not null,
  runden      integer not null,
  x           real[] not null,
  y           real[] not null,
  z           real[] not null,
  flaechen    jsonb not null default '[]'::jsonb,
  tag         date not null default current_date,
  heute       integer not null default 1,
  updated_at  timestamptz not null default now()
);
create unique index if not exists track_profile_contributions_eine_je_person
  on public.track_profile_contributions (user_id, strecke, variante);
create index if not exists track_profile_contributions_strecke
  on public.track_profile_contributions (strecke, variante, updated_at desc);

alter table public.track_profile_contributions drop constraint if exists track_profile_contributions_check;
alter table public.track_profile_contributions add constraint track_profile_contributions_check check (
  sim in ('iRacing')
  and char_length(strecke) between 2 and 120 and char_length(variante) <= 80
  and laenge_m between 300 and 30000 and breite between 6 and 20 and runden between 1 and 100000
  and array_length(x, 1) = 1001 and array_length(y, 1) = 1001 and array_length(z, 1) = 1001
  and jsonb_typeof(flaechen) = 'array' and jsonb_array_length(flaechen) <= 400);

create table if not exists public.track_profiles (
  strecke       text not null,
  variante      text not null default '',
  ursprung_lat  double precision not null,
  ursprung_lon  double precision not null,
  laenge_m      real not null,
  breite        real not null,
  x             real[] not null,
  y             real[] not null,
  z             real[] not null,
  flaechen      jsonb not null default '[]'::jsonb,
  beitraege     integer not null,
  runden        integer not null,
  updated_at    timestamptz not null default now(),
  primary key (strecke, variante)
);

alter table public.track_profile_contributions enable row level security;
alter table public.track_profiles enable row level security;
revoke all on public.track_profile_contributions from public, anon, authenticated;
revoke all on public.track_profiles from public, anon, authenticated;
drop policy if exists "GSRA: Streckenprofil-Beiträge nur über Funktionen" on public.track_profile_contributions;
create policy "GSRA: Streckenprofil-Beiträge nur über Funktionen" on public.track_profile_contributions
  as restrictive for all to public using (false) with check (false);
drop policy if exists "GSRA: Streckenprofile nur über Funktionen" on public.track_profiles;
create policy "GSRA: Streckenprofile nur über Funktionen" on public.track_profiles
  as restrictive for all to public using (false) with check (false);

-- ---------------------------------------------------------
-- Prüfen: eine Reihe mit genau 1001 endlichen Werten im Bereich
-- ---------------------------------------------------------
create or replace function public.track_profile_reihe_ok(_werte real[], _min real, _max real)
returns boolean
language sql
immutable
set search_path = public
as $$
  select _werte is not null
     and array_length(_werte, 1) = 1001 and array_ndims(_werte) = 1
     and not exists (select 1 from unnest(_werte) w
                      where w is null or w = 'NaN'::real or w = 'Infinity'::real or w = '-Infinity'::real or w < _min or w > _max);
$$;
revoke execute on function public.track_profile_reihe_ok(real[], real, real) from public, anon, authenticated;

-- ---------------------------------------------------------
-- Randsteine bereinigen: nur bekannte Felder, nur gültige Abschnitte (alles andere fällt weg); null = kein Array
-- ---------------------------------------------------------
create or replace function public.track_profile_flaechen_sauber(_f jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case when _f is null or jsonb_typeof(_f) <> 'array' then null
              when jsonb_array_length(_f) > 400 then null else (
    select coalesce(jsonb_agg(jsonb_build_object('art', e ->> 'art', 'seite', (e ->> 'seite')::numeric::integer,
                                                 'von', round((e ->> 'von')::numeric, 5), 'bis', round((e ->> 'bis')::numeric, 5))
                              order by (e ->> 'von')::numeric), '[]'::jsonb)
      from jsonb_array_elements(_f) e
     where jsonb_typeof(e) = 'object'
       and e ->> 'art' in ('randstein', 'neben')
       and jsonb_typeof(e -> 'seite') = 'number' and jsonb_typeof(e -> 'von') = 'number' and jsonb_typeof(e -> 'bis') = 'number'
       and case when jsonb_typeof(e -> 'seite') = 'number' and jsonb_typeof(e -> 'von') = 'number' and jsonb_typeof(e -> 'bis') = 'number'
                then (e ->> 'seite')::numeric in (1, -1)
                     and (e ->> 'von')::numeric between 0 and 1 and (e ->> 'bis')::numeric between 0 and 1
                     and (e ->> 'von')::numeric <= (e ->> 'bis')::numeric
                     and (e ->> 'bis')::numeric - (e ->> 'von')::numeric <= 0.25
                else false end)
  end;
$$;
revoke execute on function public.track_profile_flaechen_sauber(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------
-- Gemeinsames Profil neu berechnen (intern): Median der letzten 25 Beiträge, Randsteine per Abstimmung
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

  insert into public.track_profiles as t (strecke, variante, ursprung_lat, ursprung_lon, laenge_m, breite, x, y, z, flaechen, beitraege, runden, updated_at)
  values (_strecke, _variante, _lat0, _lon0, _laenge, _breite, _x, _y, _z, _fl, _alle, _runden, now())
  on conflict (strecke, variante) do update
    set laenge_m = excluded.laenge_m, breite = excluded.breite, x = excluded.x, y = excluded.y, z = excluded.z,
        flaechen = excluded.flaechen, beitraege = excluded.beitraege, runden = excluded.runden, updated_at = now();
end;
$$;
revoke execute on function public.track_profile_neu_berechnen(text, text, double precision, double precision) from public, anon, authenticated;

-- Beiträge gelöscht (eigener, Konto gelöscht, Aufräumen): gemeinsames Profil der betroffenen Strecken neu berechnen
create or replace function public.track_profile_nach_loeschen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _s record;
begin
  for _s in select distinct strecke, variante from weg loop
    perform public.track_profile_neu_berechnen(_s.strecke, _s.variante);
  end loop;
  return null;
end;
$$;
revoke execute on function public.track_profile_nach_loeschen() from public, anon, authenticated;
drop trigger if exists track_profile_nach_loeschen on public.track_profile_contributions;
create trigger track_profile_nach_loeschen
  after delete on public.track_profile_contributions
  referencing old table as weg
  for each statement execute function public.track_profile_nach_loeschen();

-- ---------------------------------------------------------
-- Beitrag teilen (ersetzt den eigenen bisherigen dieser Strecke)
-- ---------------------------------------------------------
create or replace function public.track_profile_add(
  _strecke text, _ursprung_lat double precision, _ursprung_lon double precision,
  _laenge_m real, _breite real, _runden integer, _x real[], _y real[], _z real[], _flaechen jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _str  text := left(btrim(regexp_replace(coalesce(_strecke, ''), '[[:cntrl:]]', ' ', 'g')), 120);
  _var  text;
  _k    constant double precision := pi() / 180 * 6378137;
  _fl   jsonb := public.track_profile_flaechen_sauber(_flaechen);
  _lat0 double precision;
  _lon0 double precision;
  _gem  public.track_profiles%rowtype;
  _hat_gem boolean;
  _f    double precision;
  _dx   double precision;
  _dy   double precision;
  _x2   real[];
  _y2   real[];
  _weg  double precision;
  _sprung double precision;
  _rms  double precision;
  _heute integer;
  _tag  integer;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if char_length(_str) < 2 then raise exception 'Die Strecke fehlt.'; end if;
  if _ursprung_lat is null or _ursprung_lon is null or _ursprung_lat = 'NaN'::float8 or _ursprung_lon = 'NaN'::float8
     or abs(_ursprung_lat) > 85 or abs(_ursprung_lon) > 180 then
    raise exception 'Der Ursprung (GPS) ist ungültig.';
  end if;
  if _laenge_m is null or _laenge_m = 'NaN'::real or _laenge_m < 300 or _laenge_m > 30000 then raise exception 'Die Streckenlänge ist nicht plausibel.'; end if;
  if _breite is null or _breite = 'NaN'::real or _breite < 6 or _breite > 20 then raise exception 'Die Streckenbreite ist nicht plausibel.'; end if;
  if _runden is null or _runden < 1 or _runden > 100000 then raise exception 'Die Rundenzahl ist nicht plausibel.'; end if;
  if not public.track_profile_reihe_ok(_x, -20000, 20000) or not public.track_profile_reihe_ok(_y, -20000, 20000)
     or not public.track_profile_reihe_ok(_z, -500, 9000) then
    raise exception 'Die Streckenpunkte sind ungültig (genau 1001 endliche Werte je Reihe).';
  end if;
  if _fl is null then raise exception 'Die Randsteine sind ungültig (höchstens 400 Abschnitte).'; end if;
  -- geschlossen, ohne Sprünge, Länge passt
  if sqrt((_x[1001] - _x[1]) ^ 2 + (_y[1001] - _y[1]) ^ 2) > 50 then raise exception 'Die Runde ist nicht geschlossen.'; end if;
  select sum(d), max(d) into _weg, _sprung
    from (select sqrt((_x[i] - _x[i - 1]) ^ 2 + (_y[i] - _y[i - 1]) ^ 2) as d from generate_series(2, 1001) i) t;
  if _sprung > _laenge_m / 1000 * 4 + 5 then raise exception 'Die Streckenpunkte springen.'; end if;
  if abs(_weg - _laenge_m) > _laenge_m * 0.1 then raise exception 'Die Länge passt nicht zu den Streckenpunkten.'; end if;

  -- nacheinander je Person und je Strecke (parallele Aufrufe rutschen nicht durch die Grenzen)
  perform pg_advisory_xact_lock(hashtextextended('gsra-streckenprofile:' || _me::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('gsra-streckenprofil:' || _str, 0));
  -- Variante (z. B. Grand Prix / Junior unter demselben Namen) an der Länge erkennen: ±3 % = dieselbe Strecke.
  -- So braucht niemand den Namen der Variante – auch wer nur Runden ohne .ibt-Datei hat, findet das Profil.
  select * into _gem from public.track_profiles
   where strecke = _str and abs(laenge_m - _laenge_m) <= laenge_m * 0.03
   order by abs(laenge_m - _laenge_m) limit 1;
  _hat_gem := found;
  if _hat_gem then
    _var := _gem.variante;
    _lat0 := _gem.ursprung_lat;
    _lon0 := _gem.ursprung_lon;
  else
    if (select count(*) from public.track_profiles where strecke = _str) >= 5 then
      raise exception 'Für diese Strecke gibt es schon genug Varianten.';
    end if;
    _var := round(_laenge_m)::integer::text;
    if exists (select 1 from public.track_profiles where strecke = _str and variante = _var) then
      _var := _var || '-' || (select count(*) + 1 from public.track_profiles where strecke = _str)::text;
    end if;
    _lat0 := _ursprung_lat;
    _lon0 := _ursprung_lon;
  end if;

  -- Grenzen je Person
  select coalesce(sum(heute), 0)::integer into _tag from public.track_profile_contributions where user_id = _me and tag = current_date;
  select case when tag = current_date then heute else 0 end into _heute
    from public.track_profile_contributions where user_id = _me and strecke = _str and variante = _var;
  if coalesce(_heute, 0) >= 10 then raise exception 'Für diese Strecke hast du heute genug geteilt – morgen wieder.'; end if;
  if _tag >= 30 then raise exception 'Für heute hast du genug Streckenprofile geteilt – danke!'; end if;
  if abs(_ursprung_lat - _lat0) * _k > 20000 or abs(_ursprung_lon - _lon0) * _k * cos(radians(_lat0)) > 20000 then
    raise exception 'Das Profil liegt nicht bei der gemeinsamen Strecke.';
  end if;
  -- genau umrechnen: x' = x · cos(lat0)/cos(lat) + (lon − lon0) · k · cos(lat0), y' = y + (lat − lat0) · k
  _f  := cos(radians(_lat0)) / cos(radians(_ursprung_lat));
  _dx := (_ursprung_lon - _lon0) * _k * cos(radians(_lat0));
  _dy := (_ursprung_lat - _lat0) * _k;
  select array_agg((v * _f + _dx)::real order by i) into _x2 from unnest(_x) with ordinality u(v, i);
  select array_agg((v + _dy)::real order by i) into _y2 from unnest(_y) with ordinality u(v, i);

  -- ab 3 Beiträgen muss es zur gemeinsamen Strecke passen (verschobene oder falsche Daten)
  if _hat_gem and _gem.beitraege >= 3 then
    select sqrt(avg((a.v - g.v) ^ 2 + (b.v - h.v) ^ 2)) into _rms
      from unnest(_x2) with ordinality a(v, i)
      join unnest(_y2) with ordinality b(v, i) using (i)
      join unnest(_gem.x) with ordinality g(v, i) using (i)
      join unnest(_gem.y) with ordinality h(v, i) using (i);
    if _rms > 30 then raise exception 'Das Profil passt nicht zur gemeinsamen Strecke (weicht im Mittel % m ab).', round(_rms::numeric); end if;
  end if;

  insert into public.track_profile_contributions as c (strecke, variante, user_id, laenge_m, breite, runden, x, y, z, flaechen, tag, heute, updated_at)
  values (_str, _var, _me, _laenge_m, _breite, _runden, _x2, _y2, _z, _fl, current_date, 1, now())
  on conflict (user_id, strecke, variante) do update
    set laenge_m = excluded.laenge_m, breite = excluded.breite, runden = excluded.runden, x = excluded.x, y = excluded.y, z = excluded.z,
        flaechen = excluded.flaechen, updated_at = now(),
        heute = case when c.tag = current_date then c.heute + 1 else 1 end, tag = current_date;

  perform public.track_profile_neu_berechnen(_str, _var, _lat0, _lon0);
  -- je Strecke die 40 neuesten Beiträge behalten (der Löschen-Auslöser rechnet danach neu)
  delete from public.track_profile_contributions
   where id in (select id from public.track_profile_contributions where strecke = _str and variante = _var
                 order by updated_at desc, id offset 40);

  return (select jsonb_build_object('beitraege', beitraege, 'runden', runden, 'variante', variante) from public.track_profiles where strecke = _str and variante = _var);
end;
$$;
revoke execute on function public.track_profile_add(text, double precision, double precision, real, real, integer, real[], real[], real[], jsonb) from public, anon;
grant execute on function public.track_profile_add(text, double precision, double precision, real, real, integer, real[], real[], real[], jsonb) to authenticated;

-- ---------------------------------------------------------
-- Lesen: das gemeinsame Profil einer Strecke (die Variante mit der passenden Länge, ±5 %; ohne Länge die mit den
-- meisten Beiträgen) – ohne Angabe, wer beigetragen hat
-- ---------------------------------------------------------
create or replace function public.track_profile_get(_strecke text, _laenge_m real default null)
returns table (strecke text, variante text, ursprung_lat double precision, ursprung_lon double precision, laenge_m real, breite real,
               x real[], y real[], z real[], flaechen jsonb, beitraege integer, runden integer, eigener_beitrag boolean, stand date)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query
    select t.strecke, t.variante, t.ursprung_lat, t.ursprung_lon, t.laenge_m, t.breite, t.x, t.y, t.z, t.flaechen, t.beitraege, t.runden,
           exists (select 1 from public.track_profile_contributions c
                    where c.user_id = auth.uid() and c.strecke = t.strecke and c.variante = t.variante),
           t.updated_at::date
      from public.track_profiles t
     where t.strecke = left(btrim(coalesce(_strecke, '')), 120)
       and (_laenge_m is null or abs(t.laenge_m - _laenge_m) <= t.laenge_m * 0.05)
     order by case when _laenge_m is null then 0 else abs(t.laenge_m - _laenge_m) end, t.beitraege desc
     limit 1;
end;
$$;
revoke execute on function public.track_profile_get(text, real) from public, anon;
grant execute on function public.track_profile_get(text, real) to authenticated;

-- ---------------------------------------------------------
-- Eigene Beiträge einer Strecke zurückziehen (alle Varianten)
-- ---------------------------------------------------------
create or replace function public.track_profile_delete_mine(_strecke text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  delete from public.track_profile_contributions
   where user_id = auth.uid() and strecke = left(btrim(coalesce(_strecke, '')), 120);
  return found;
end;
$$;
revoke execute on function public.track_profile_delete_mine(text) from public, anon;
grant execute on function public.track_profile_delete_mine(text) to authenticated;

-- ---------------------------------------------------------
-- Admins (mit Zwei-Faktor): Strecke zurücksetzen – mit Protokoll, ohne Namen der Beitragenden
-- ---------------------------------------------------------
create or replace function public.track_profile_admin_reset(_strecke text, _variante text default '')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _str text := left(btrim(coalesce(_strecke, '')), 120);
  _var text := left(btrim(coalesce(_variante, '')), 80);
  _n   integer;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.is_site_admin() then raise exception 'Nur Admins (mit Zwei-Faktor) dürfen Streckenprofile zurücksetzen.'; end if;
  delete from public.track_profile_contributions where strecke = _str and variante = _var;
  get diagnostics _n = row_count;
  delete from public.track_profiles where strecke = _str and variante = _var;
  insert into public.moderation_log (actor_id, action, details)
  values (auth.uid(), 'streckenprofil_zurueckgesetzt', jsonb_build_object('strecke', _str, 'variante', _var, 'beitraege', _n));
  return _n;
end;
$$;
revoke execute on function public.track_profile_admin_reset(text, text) from public, anon;
grant execute on function public.track_profile_admin_reset(text, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Streckenprofile 065' as pruefung,
       case when to_regclass('public.track_profiles') is not null and to_regclass('public.track_profile_contributions') is not null
             and to_regprocedure('public.track_profile_add(text, double precision, double precision, real, real, integer, real[], real[], real[], jsonb)') is not null
             and to_regprocedure('public.track_profile_get(text, real)') is not null
             and to_regprocedure('public.track_profile_delete_mine(text)') is not null
             and to_regprocedure('public.track_profile_admin_reset(text, text)') is not null then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabellen nicht direkt lesbar',
       case when not has_table_privilege('authenticated', 'public.track_profiles', 'select')
             and not has_table_privilege('anon', 'public.track_profiles', 'select')
             and not has_table_privilege('authenticated', 'public.track_profile_contributions', 'select')
             and not has_table_privilege('anon', 'public.track_profile_contributions', 'select') then 'ja' else 'NEIN' end
union all
select 'Gäste ausgeschlossen',
       case when not has_function_privilege('anon', 'public.track_profile_add(text, double precision, double precision, real, real, integer, real[], real[], real[], jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.track_profile_get(text, real)', 'execute')
             and not has_function_privilege('authenticated', 'public.track_profile_neu_berechnen(text, text, double precision, double precision)', 'execute') then 'ja' else 'NEIN' end
union all
select 'Zugriffsregeln aktiv',
       case when (select relrowsecurity from pg_class where oid = 'public.track_profiles'::regclass)
             and (select relrowsecurity from pg_class where oid = 'public.track_profile_contributions'::regclass) then 'ja' else 'NEIN' end;
