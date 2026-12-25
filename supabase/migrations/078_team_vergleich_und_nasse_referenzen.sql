-- =========================================================
-- GSRA – 078: Vergleich im Team, volle Referenzrunden, nasse Strecke (Wunsch 24.12.)
-- =========================================================
-- 1) Referenzrunden auch für feuchte und nasse Strecke. Trocken, feucht und nass bleiben streng getrennt: eigene Bestenliste,
--    eigene 50 Plätze. Ältere App-Fassungen bekommen weiterhin nur trockene Runden.
-- 2) Voller Vergleich gegen eine Referenzrunde (Pole): Eine geteilte eigene Runde darf jetzt Tempo, Gas, Bremse und Gang an
--    1.001 Stellen mitbringen (bisher 201) – erst damit stimmen Bremspunkte auf wenige Meter. Nur die 10 schnellsten je
--    Strecke, Auto und Nässe behalten diese feinen Werte, das spart Speicher. Pedalwerte bekommt nur, wer Pole, Alliance
--    oder gerade die Probezeit hat; eine eigene Runde sieht jeder selbst.
-- 3) Vergleich im Team (Alliance): Wer es einschaltet, zeigt dem eigenen Team seine gültigen Runden aus dem Konto (068).
--     * Aus, bis man es selbst einschaltet; jederzeit wieder aus; gilt nur für das jetzige Team – wer das Team wechselt oder
--       verlässt, teilt nichts mehr, und wer kein laufendes Alliance-Abo hat, sieht nichts.
--     * Ungültige Runden, andere Teams, Gäste, Gesperrte: kein Zugriff. Löschen und Ändern bleibt nur beim Besitzer.
-- Voraussetzung: 077. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- Hilfen (nur intern)
-- ---------------------------------------------------------
-- Nässe-Stufe der Simulation (1 trocken … 7 extrem nass) → Gruppe, wie in der App (naesse.ts); unbekannt gilt als trocken
create or replace function public.fahrbahn_gruppe(_naesse smallint)
returns text
language sql
immutable
set search_path = public
as $$
  select case when _naesse is null or _naesse <= 2 then 'trocken' when _naesse <= 4 then 'feucht' else 'nass' end;
$$;
revoke execute on function public.fahrbahn_gruppe(smallint) from public, anon, authenticated;

-- Hat diese Person Pole (Abo, Alliance, laufende Probezeit, Admin)?
create or replace function public.app_hat_pole(_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _user is not null and (public.plan_of(_user) in ('pole', 'alliance')
    or exists (select 1 from public.app_proben p where p.user_id = _user and p.ende > now())
    or exists (select 1 from public.profiles x where x.id = _user and x.role = 'admin'));
$$;
revoke execute on function public.app_hat_pole(uuid) from public, anon, authenticated;

-- Laufendes Alliance-Team dieser Person (gleiche Regel wie plan_of), sonst null
create or replace function public.team_aktiv(_user uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select t.id from public.team_members tm join public.teams t on t.id = tm.team_id
   where tm.user_id = _user and t.status in ('active', 'trialing', 'past_due')
     and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')
   limit 1;
$$;
revoke execute on function public.team_aktiv(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 1) + 2) Referenzrunden: Nässe und feine Werte
-- ---------------------------------------------------------
alter table public.reference_laps add column if not exists naesse smallint;
alter table public.reference_laps add column if not exists schritt_ms smallint[];  -- Zeit je Tausendstel der Strecke (1.000 Werte)
alter table public.reference_laps add column if not exists tempo_fein smallint[];  -- Zehntel km/h (1.001 Werte)
alter table public.reference_laps add column if not exists gas_fein smallint[];    -- Prozent
alter table public.reference_laps add column if not exists bremse_fein smallint[]; -- Prozent
alter table public.reference_laps add column if not exists gang_fein smallint[];   -- -1 rückwärts, 0 Leerlauf, 1 …

alter table public.reference_laps drop constraint if exists reference_laps_naesse_check;
alter table public.reference_laps add constraint reference_laps_naesse_check check (naesse is null or naesse between 1 and 7);
alter table public.reference_laps drop constraint if exists reference_laps_fein_check;
alter table public.reference_laps add constraint reference_laps_fein_check
  check (num_nonnulls(schritt_ms, tempo_fein, gas_fein, bremse_fein, gang_fein) = 0
         or (quelle = 'eigen' and coalesce(array_length(schritt_ms, 1), 0) = 1000 and coalesce(array_length(tempo_fein, 1), 0) = 1001
             and coalesce(array_length(gas_fein, 1), 0) = 1001 and coalesce(array_length(bremse_fein, 1), 0) = 1001
             and coalesce(array_length(gang_fein, 1), 0) = 1001));

create or replace function public.reference_lap_fein_ok(_werte smallint[], _anzahl integer, _min integer, _max integer)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(array_ndims(_werte), 0) = 1 and array_length(_werte, 1) = _anzahl
         and not exists (select 1 from unnest(_werte) w where w is null or w < _min or w > _max);
$$;
revoke execute on function public.reference_lap_fein_ok(smallint[], integer, integer, integer) from public, anon, authenticated;

-- Hochladen mit Nässe und feinen Werten. _naesse hat bewusst keinen Vorgabewert: So bleibt eindeutig, welche Fassung eine
-- ältere App meint (sie nennt _naesse nicht und landet bei der alten Fassung unten).
create or replace function public.reference_lap_add(
  _strecke text, _fahrzeug text, _laenge_m real, _zeit_s real, _quelle text, _zeitverlauf real[], _naesse smallint,
  _tempo real[] default null, _gas real[] default null, _bremse real[] default null,
  _schritt_ms smallint[] default null, _tempo_fein smallint[] default null, _gas_fein smallint[] default null,
  _bremse_fein smallint[] default null, _gang_fein smallint[] default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _str  text := left(btrim(regexp_replace(coalesce(_strecke, ''), '[[:cntrl:]]', ' ', 'g')), 120);
  _fz   text := left(btrim(regexp_replace(coalesce(_fahrzeug, ''), '[[:cntrl:]]', ' ', 'g')), 120);
  _gr   text;
  _fein integer := num_nonnulls(_schritt_ms, _tempo_fein, _gas_fein, _bremse_fein, _gang_fein);
  _id   uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _quelle is null or _quelle not in ('eigen', 'feld') then raise exception 'Unbekannte Herkunft.'; end if;
  if char_length(_str) < 2 or char_length(_fz) < 1 then raise exception 'Strecke oder Auto fehlt.'; end if;
  if _zeit_s is null or _zeit_s = 'NaN'::real or _zeit_s < 20 or _zeit_s > 1800 then raise exception 'Die Rundenzeit ist nicht plausibel.'; end if;
  if _laenge_m is not null and (_laenge_m = 'NaN'::real or _laenge_m < 300 or _laenge_m > 30000) then raise exception 'Die Streckenlänge ist nicht plausibel.'; end if;
  if _naesse is not null and _naesse not between 1 and 7 then raise exception 'Die Angabe zur Nässe ist ungültig.'; end if;
  if not public.reference_lap_reihe_ok(_zeitverlauf, 0, 1800) or _zeitverlauf is null then raise exception 'Der Zeitverlauf ist ungültig.'; end if;
  -- beginnt bei 0, steigt stetig, endet bei der Rundenzeit
  if _zeitverlauf[1] > 0.5
     or abs(_zeitverlauf[201] - _zeit_s) > _zeit_s * 0.02
     or exists (select 1 from generate_series(2, 201) i where _zeitverlauf[i] < _zeitverlauf[i - 1]) then
    raise exception 'Der Zeitverlauf passt nicht zur Rundenzeit.';
  end if;
  if _quelle = 'feld' and (_tempo is not null or _gas is not null or _bremse is not null or _fein > 0) then
    raise exception 'Runden aus dem Feld haben keine Pedaldaten.';
  end if;
  if not public.reference_lap_reihe_ok(_tempo, 0, 500) or not public.reference_lap_reihe_ok(_gas, 0, 100)
     or not public.reference_lap_reihe_ok(_bremse, 0, 100) then
    raise exception 'Tempo, Gas oder Bremse sind ungültig.';
  end if;
  -- feine Werte: alle fünf Reihen oder keine; die Schritte ergeben zusammen die Rundenzeit
  if _fein > 0 then
    if _fein < 5 or not public.reference_lap_fein_ok(_schritt_ms, 1000, 0, 32767) or not public.reference_lap_fein_ok(_tempo_fein, 1001, 0, 5000)
       or not public.reference_lap_fein_ok(_gas_fein, 1001, 0, 100) or not public.reference_lap_fein_ok(_bremse_fein, 1001, 0, 100)
       or not public.reference_lap_fein_ok(_gang_fein, 1001, -1, 12) then
      raise exception 'Die genauen Messwerte sind ungültig.';
    end if;
    if abs((select sum(s) from unnest(_schritt_ms) s) / 1000.0 - _zeit_s) > _zeit_s * 0.02 then
      raise exception 'Die genauen Messwerte passen nicht zur Rundenzeit.';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('gsra-referenzrunden:' || _me::text, 0));
  if (select count(*) from public.reference_laps where hochgeladen_von = _me and created_at > now() - interval '1 day') >= 60 then
    raise exception 'Für heute hast du genug Runden geteilt – danke!';
  end if;

  -- Dieselbe Feld-Runde melden oft mehrere aus demselben Rennen: nur einmal speichern
  if _quelle = 'feld' then
    select id into _id from public.reference_laps
     where quelle = 'feld' and strecke = _str and fahrzeug = _fz and abs(zeit_s - _zeit_s) < 0.0005
       and created_at > now() - interval '6 hours'
     limit 1;
    if _id is not null then return _id; end if;
  end if;

  insert into public.reference_laps (strecke, fahrzeug, laenge_m, zeit_s, quelle, zeitverlauf, tempo, gas, bremse, naesse,
                                     schritt_ms, tempo_fein, gas_fein, bremse_fein, gang_fein, hochgeladen_von)
  values (_str, _fz, _laenge_m, _zeit_s, _quelle, _zeitverlauf, _tempo, _gas, _bremse, _naesse,
          _schritt_ms, _tempo_fein, _gas_fein, _bremse_fein, _gang_fein, _me)
  returning id into _id;

  -- Je Strecke, Auto und Nässe: die 50 schnellsten bleiben, die 10 schnellsten mit genauen Werten behalten diese
  _gr := public.fahrbahn_gruppe(_naesse);
  delete from public.reference_laps r
   where r.id in (select x.id from public.reference_laps x
                   where x.strecke = _str and x.fahrzeug = _fz and public.fahrbahn_gruppe(x.naesse) = _gr
                   order by x.zeit_s, x.created_at offset 50);
  update public.reference_laps r
     set schritt_ms = null, tempo_fein = null, gas_fein = null, bremse_fein = null, gang_fein = null
   where r.id in (select x.id from public.reference_laps x
                   where x.strecke = _str and x.fahrzeug = _fz and public.fahrbahn_gruppe(x.naesse) = _gr and x.schritt_ms is not null
                   order by x.zeit_s, x.created_at offset 10);
  return (select id from public.reference_laps where id = _id); -- null, wenn sie gleich wieder rausfiel (zu langsam)
end;
$$;
revoke execute on function public.reference_lap_add(text, text, real, real, text, real[], smallint, real[], real[], real[], smallint[], smallint[], smallint[], smallint[], smallint[]) from public, anon;
grant execute on function public.reference_lap_add(text, text, real, real, text, real[], smallint, real[], real[], real[], smallint[], smallint[], smallint[], smallint[], smallint[]) to authenticated;

-- Ältere App-Fassungen teilen nur bei trockener Strecke: gleiche Prüfungen, gleiche Grenzen
create or replace function public.reference_lap_add(
  _strecke text, _fahrzeug text, _laenge_m real, _zeit_s real, _quelle text,
  _zeitverlauf real[], _tempo real[] default null, _gas real[] default null, _bremse real[] default null)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.reference_lap_add(_strecke => _strecke, _fahrzeug => _fahrzeug, _laenge_m => _laenge_m, _zeit_s => _zeit_s, _quelle => _quelle,
    _zeitverlauf => _zeitverlauf, _naesse => null::smallint, _tempo => _tempo, _gas => _gas, _bremse => _bremse);
$$;
revoke execute on function public.reference_lap_add(text, text, real, real, text, real[], real[], real[], real[]) from public, anon;
grant execute on function public.reference_lap_add(text, text, real, real, text, real[], real[], real[], real[]) to authenticated;

-- Lesen für ältere App-Fassungen: nur trockene Runden; Tempo und Gas nur mit Pole (die alte App nutzt sie nicht)
create or replace function public.reference_laps_get(_strecke text, _fahrzeug text default null, _anzahl integer default 5)
returns table (id uuid, strecke text, fahrzeug text, laenge_m real, zeit_s real, quelle text,
               zeitverlauf real[], tempo real[], gas real[], bremse real[], eigene boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _pole boolean;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  _pole := public.app_hat_pole(auth.uid());
  return query
    select r.id, r.strecke, r.fahrzeug, r.laenge_m, r.zeit_s, r.quelle, r.zeitverlauf,
           case when _pole or r.hochgeladen_von = auth.uid() then r.tempo end, case when _pole or r.hochgeladen_von = auth.uid() then r.gas end, r.bremse,
           -- Datum nur tagesgenau: erschwert, eine anonyme Runde einem öffentlichen Rennergebnis zuzuordnen
           r.hochgeladen_von = auth.uid(), date_trunc('day', r.created_at)
      from public.reference_laps r
     where r.strecke = left(btrim(coalesce(_strecke, '')), 120)
       and (_fahrzeug is null or r.fahrzeug = left(btrim(_fahrzeug), 120))
       and public.fahrbahn_gruppe(r.naesse) = 'trocken'
     order by r.zeit_s, r.created_at
     limit greatest(1, least(coalesce(_anzahl, 5), 20));
end;
$$;
revoke execute on function public.reference_laps_get(text, text, integer) from public, anon;
grant execute on function public.reference_laps_get(text, text, integer) to authenticated;

-- Die schnellsten Runden für Strecke, Auto und Nässe (trocken, feucht, nass) – mit Zeitverlauf und Bremse (Piepton), ohne den
-- Rest; _nur_zeiten: ganz ohne Verläufe, für die Auswahl im Vergleich
create or replace function public.reference_laps_liste(_strecke text, _fahrzeug text, _gruppe text default 'trocken', _anzahl integer default 5, _nur_zeiten boolean default false)
returns table (id uuid, strecke text, fahrzeug text, laenge_m real, zeit_s real, quelle text, naesse smallint,
               zeitverlauf real[], bremse real[], genau boolean, eigene boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query
    select r.id, r.strecke, r.fahrzeug, r.laenge_m, r.zeit_s, r.quelle, r.naesse,
           case when not _nur_zeiten then r.zeitverlauf end, case when not _nur_zeiten then r.bremse end,
           r.schritt_ms is not null, r.hochgeladen_von = auth.uid(), date_trunc('day', r.created_at)
      from public.reference_laps r
     where r.strecke = left(btrim(coalesce(_strecke, '')), 120)
       and r.fahrzeug = left(btrim(coalesce(_fahrzeug, '')), 120)
       and public.fahrbahn_gruppe(r.naesse) = coalesce(_gruppe, 'trocken')
     order by r.zeit_s, r.created_at
     limit greatest(1, least(coalesce(_anzahl, 5), 20));
end;
$$;
revoke execute on function public.reference_laps_liste(text, text, text, integer, boolean) from public, anon;
grant execute on function public.reference_laps_liste(text, text, text, integer, boolean) to authenticated;

-- Eine Referenzrunde ganz: Tempo, Gas, Bremse, Gang. Nur mit Pole – oder die eigene. Nie, wer sie hochgeladen hat.
create or replace function public.reference_lap_ganz(_id uuid)
returns table (id uuid, strecke text, fahrzeug text, laenge_m real, zeit_s real, quelle text, naesse smallint,
               zeitverlauf real[], tempo real[], gas real[], bremse real[],
               schritt_ms smallint[], tempo_fein smallint[], gas_fein smallint[], bremse_fein smallint[], gang_fein smallint[])
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.app_hat_pole(_me) and not exists (select 1 from public.reference_laps x where x.id = _id and x.hochgeladen_von = _me) then
    raise exception 'Der Vergleich mit Tempo, Gas und Bremse gehört zum Pole-Abo.';
  end if;
  return query
    select r.id, r.strecke, r.fahrzeug, r.laenge_m, r.zeit_s, r.quelle, r.naesse, r.zeitverlauf, r.tempo, r.gas, r.bremse,
           r.schritt_ms, r.tempo_fein, r.gas_fein, r.bremse_fein, r.gang_fein
      from public.reference_laps r where r.id = _id;
end;
$$;
revoke execute on function public.reference_lap_ganz(uuid) from public, anon;
grant execute on function public.reference_lap_ganz(uuid) to authenticated;

-- Kärtchen für ältere App-Fassungen: nur trocken (sonst stünde dort eine Karte ohne Runden)
create or replace function public.reference_laps_overview(_strecke text default null)
returns table (strecke text, fahrzeug text, anzahl integer, offiziell integer, aus_rennen integer,
               bestzeit_s real, mit_pedalen boolean, zuletzt timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query
    select r.strecke, r.fahrzeug,
           count(*)::integer,
           (count(*) filter (where r.quelle = 'eigen'))::integer,
           (count(*) filter (where r.quelle = 'feld'))::integer,
           min(r.zeit_s),
           bool_or(r.bremse is not null),
           date_trunc('day', max(r.created_at))
      from public.reference_laps r
     where (_strecke is null or r.strecke = left(btrim(_strecke), 120)) and public.fahrbahn_gruppe(r.naesse) = 'trocken'
     group by r.strecke, r.fahrzeug
     order by max(r.created_at) desc
     limit 200;
end;
$$;
revoke execute on function public.reference_laps_overview(text) from public, anon;
grant execute on function public.reference_laps_overview(text) to authenticated;

-- Kärtchen je Strecke, Auto und Nässe
create or replace function public.reference_laps_karten(_strecke text default null)
returns table (strecke text, fahrzeug text, gruppe text, anzahl integer, offiziell integer, aus_rennen integer,
               bestzeit_s real, mit_pedalen boolean, zuletzt timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query
    select r.strecke, r.fahrzeug, public.fahrbahn_gruppe(r.naesse),
           count(*)::integer,
           (count(*) filter (where r.quelle = 'eigen'))::integer,
           (count(*) filter (where r.quelle = 'feld'))::integer,
           min(r.zeit_s),
           bool_or(r.bremse is not null),
           date_trunc('day', max(r.created_at))
      from public.reference_laps r
     where _strecke is null or r.strecke = left(btrim(_strecke), 120)
     group by r.strecke, r.fahrzeug, public.fahrbahn_gruppe(r.naesse)
     order by max(r.created_at) desc
     limit 200;
end;
$$;
revoke execute on function public.reference_laps_karten(text) from public, anon;
grant execute on function public.reference_laps_karten(text) to authenticated;

-- ---------------------------------------------------------
-- 3) Runden im Konto: Nässe dazu (damit das Team trockene und nasse Bestzeiten unterscheidet)
-- ---------------------------------------------------------
alter table public.konto_runden add column if not exists naesse smallint;
alter table public.konto_runden drop constraint if exists konto_runden_naesse;
alter table public.konto_runden add constraint konto_runden_naesse check (naesse is null or naesse between 1 and 7);

create or replace function public.konto_runde_anlegen(
  _strecke text, _fahrzeug text, _laenge_m real, _datum timestamptz, _nr integer, _zeit double precision, _gueltig boolean, _punkte integer, _naesse smallint)
returns table (runde_id bigint, neu boolean)
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _s text := btrim(coalesce(_strecke, ''));
  _f text := nullif(btrim(coalesce(_fahrzeug, '')), '');
  _id bigint;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if char_length(_s) not between 1 and 120 or _s ~ '[[:cntrl:]]' then raise exception 'Ungültige Strecke.'; end if;
  if _f is not null and (char_length(_f) > 120 or _f ~ '[[:cntrl:]]') then raise exception 'Ungültiges Fahrzeug.'; end if;
  if _datum is null or _datum > now() + interval '1 day' or _datum < timestamptz '2020-01-01' then raise exception 'Ungültiges Datum.'; end if;
  if _zeit is null or not (_zeit >= 5 and _zeit <= 3600) then raise exception 'Ungültige Rundenzeit.'; end if;
  if _punkte is null or _punkte not between 50 and 12000 then raise exception 'Ungültige Anzahl Messpunkte.'; end if;
  if _laenge_m is not null and not (_laenge_m >= 200 and _laenge_m <= 40000) then raise exception 'Ungültige Streckenlänge.'; end if;
  if _naesse is not null and _naesse not between 1 and 7 then raise exception 'Ungültige Angabe zur Nässe.'; end if;
  -- je Person nacheinander (Grenzen zählen sonst bei gleichzeitigen Aufrufen doppelt)
  perform pg_advisory_xact_lock(hashtext('konto_runden:' || _me::text));
  select r.id into _id from public.konto_runden r
    where r.user_id = _me and r.strecke = _s and r.datum = _datum and r.nr = coalesce(_nr, 0);
  if _id is not null then
    update public.konto_runden r set naesse = _naesse where r.id = _id and r.naesse is null and _naesse is not null; -- ältere Runde: Angabe nachtragen
    return query select _id, false;
    return;
  end if;
  if (select count(*) from public.konto_runden r where r.user_id = _me) >= 300 then
    raise exception 'Höchstens 300 Runden im Konto – bitte lösche ältere Runden.';
  end if;
  if (select count(*) from public.konto_runden r where r.user_id = _me and r.created_at > now() - interval '1 hour') >= 120 then
    raise exception 'Zu viele Runden in kurzer Zeit – bitte versuche es später noch einmal.';
  end if;
  insert into public.konto_runden (user_id, strecke, fahrzeug, laenge_m, datum, nr, zeit, gueltig, punkte, naesse)
    values (_me, _s, _f, _laenge_m, _datum, coalesce(_nr, 0), _zeit, coalesce(_gueltig, false), _punkte, _naesse)
    returning id into _id;
  return query select _id, true;
end;
$$;
revoke execute on function public.konto_runde_anlegen(text, text, real, timestamptz, integer, double precision, boolean, integer, smallint) from public, anon;
grant execute on function public.konto_runde_anlegen(text, text, real, timestamptz, integer, double precision, boolean, integer, smallint) to authenticated;
-- Die Fassung aus 068 (ohne _naesse) bleibt unverändert für ältere Apps.

-- ---------------------------------------------------------
-- 4) Vergleich im Team
-- ---------------------------------------------------------
create table if not exists public.team_runden_frei (
  user_id uuid primary key references auth.users(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  seit    timestamptz not null default now()
);
create index if not exists team_runden_frei_team on public.team_runden_frei (team_id);
alter table public.team_runden_frei enable row level security;
revoke all on public.team_runden_frei from public, anon, authenticated;

-- Wer teilt gerade mit dem Team der fragenden Person? (sie selbst nicht, Gesperrte nicht)
create or replace function public.team_runden_von()
returns table (person uuid)
language sql
stable
security definer
set search_path = public
as $$
  select f.user_id from public.team_runden_frei f
   where f.team_id = public.team_aktiv(auth.uid()) and f.team_id = public.team_aktiv(f.user_id) and f.user_id <> auth.uid()
     and not exists (select 1 from public.user_bans b where b.user_id = f.user_id and b.lifted_at is null and (b.banned_until is null or b.banned_until > now()));
$$;
revoke execute on function public.team_runden_von() from public, anon, authenticated;

-- Einschalten oder ausschalten – gilt für das jetzige Team
create or replace function public.team_runden_teilen(_an boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _team uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if coalesce(_an, false) is false then
    delete from public.team_runden_frei where user_id = _me; -- ausschalten geht immer
    return false;
  end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  _team := public.team_aktiv(_me);
  if _team is null then raise exception 'Der Vergleich im Team gehört zum Alliance-Abo.'; end if;
  insert into public.team_runden_frei (user_id, team_id) values (_me, _team)
    on conflict (user_id) do update set team_id = excluded.team_id, seit = now();
  return true;
end;
$$;
revoke execute on function public.team_runden_teilen(boolean) from public, anon;
grant execute on function public.team_runden_teilen(boolean) to authenticated;

-- Stand: bin ich in einem Team, teile ich, wer teilt noch?
create or replace function public.team_runden_stand()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _team uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  _team := public.team_aktiv(_me);
  if _team is null then return jsonb_build_object('team', false, 'teile', false, 'mitglieder', '[]'::jsonb); end if;
  return jsonb_build_object('team', true,
    'teile', exists (select 1 from public.team_runden_frei f where f.user_id = _me and f.team_id = _team),
    'mitglieder', (select coalesce(jsonb_agg(jsonb_build_object('id', tm.user_id, 'name', p.username, 'bild', p.avatar_url,
                                                                'teilt', tm.user_id in (select v.person from public.team_runden_von() v))
                                             order by p.username), '[]'::jsonb)
                     from public.team_members tm left join public.profiles p on p.id = tm.user_id
                    where tm.team_id = _team and tm.user_id <> _me));
end;
$$;
revoke execute on function public.team_runden_stand() from public, anon;
grant execute on function public.team_runden_stand() to authenticated;

-- Gültige Runden der Teamkollegen: mit Strecke die 5 schnellsten je Person, Auto und Nässe; ohne Strecke je Strecke die schnellste
create or replace function public.team_runden(_strecke text default null)
returns table (runde_id bigint, person uuid, name text, strecke text, fahrzeug text, laenge_m real, datum timestamptz, nr integer,
               zeit double precision, naesse smallint, punkte integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.team_aktiv(auth.uid()) is null then raise exception 'Der Vergleich im Team gehört zum Alliance-Abo.'; end if;
  return query
    select x.id, x.user_id, p.username::text, x.strecke, x.fahrzeug, x.laenge_m, x.datum, x.nr, x.zeit, x.naesse, x.punkte
      from (select r.*, row_number() over (partition by r.user_id, r.strecke, r.fahrzeug, public.fahrbahn_gruppe(r.naesse) order by r.zeit, r.datum) as rang
              from public.konto_runden r
             where r.gueltig and r.user_id in (select v.person from public.team_runden_von() v)
               and (_strecke is null or r.strecke = btrim(_strecke))) x
      left join public.profiles p on p.id = x.user_id
     where x.rang <= case when _strecke is null then 1 else 5 end
     order by x.strecke, x.zeit
     limit 300;
end;
$$;
revoke execute on function public.team_runden(text) from public, anon;
grant execute on function public.team_runden(text) to authenticated;

-- Speicher: Messpunkte einer gültigen Runde lesen, deren Besitzer gerade mit meinem Team teilt
create or replace function public.team_runde_datei_erlaubt(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _t text[];
begin
  if auth.uid() is null or public.is_banned() then return false; end if;
  _t := regexp_match(coalesce(_name, ''), '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/runde-([0-9]{1,18})\.bin$');
  if _t is null then return false; end if;
  return exists (select 1 from public.konto_runden r where r.id = _t[2]::bigint and r.user_id = _t[1]::uuid and r.gueltig)
     and _t[1]::uuid in (select v.person from public.team_runden_von() v);
end;
$$;
revoke execute on function public.team_runde_datei_erlaubt(text) from public, anon;
grant execute on function public.team_runde_datei_erlaubt(text) to authenticated;

-- Nur das LESEN wird weiter; Hochladen, Ändern und Löschen bleiben wie in 068 beim eigenen Ordner
drop policy if exists "GSRA Konto-Runden Dateien nur eigene (Sperre)" on storage.objects;
create policy "GSRA Konto-Runden Dateien nur eigene (Sperre)" on storage.objects
  as restrictive for select
  using (bucket_id <> 'runden' or public.konto_runde_datei_erlaubt(name) or public.team_runde_datei_erlaubt(name));

drop policy if exists "GSRA Team-Runden Dateien lesen" on storage.objects;
create policy "GSRA Team-Runden Dateien lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'runden' and public.team_runde_datei_erlaubt(name));

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Team-Vergleich und nasse Referenzen 078' as pruefung,
       case when to_regprocedure('public.reference_lap_ganz(uuid)') is not null
             and to_regprocedure('public.reference_laps_liste(text, text, text, integer, boolean)') is not null
             and to_regprocedure('public.reference_laps_karten(text)') is not null
             and to_regprocedure('public.konto_runde_anlegen(text,text,real,timestamptz,integer,double precision,boolean,integer,smallint)') is not null
             and to_regprocedure('public.team_runden(text)') is not null
             and pg_get_functiondef('public.reference_laps_get(text, text, integer)'::regprocedure) like '%fahrbahn_gruppe%'
             and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                         and policyname = 'GSRA Konto-Runden Dateien nur eigene (Sperre)' and permissive = 'RESTRICTIVE' and qual like '%team_runde_datei_erlaubt%')
             and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'GSRA Team-Runden Dateien lesen')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Freigaben nicht direkt lesbar oder änderbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.team_runden_frei', 'select')
             and not has_table_privilege('authenticated', 'public.team_runden_frei', 'insert')
             and not has_table_privilege('authenticated', 'public.team_runden_frei', 'update')
             and not has_table_privilege('authenticated', 'public.reference_laps', 'select')
             and not has_function_privilege('authenticated', 'public.team_runden_von()', 'execute')
             and not has_function_privilege('authenticated', 'public.app_hat_pole(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.team_runden(text)', 'execute')
             and not has_function_privilege('anon', 'public.team_runden_teilen(boolean)', 'execute')
             and not has_function_privilege('anon', 'public.reference_lap_ganz(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.reference_laps_liste(text, text, text, integer, boolean)', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Runden im Konto weiterhin nur über die Funktion änderbar',
       case when not has_table_privilege('authenticated', 'public.konto_runden', 'insert')
             and not has_table_privilege('authenticated', 'public.konto_runden', 'update')
            then 'ja' else 'NEIN' end;
