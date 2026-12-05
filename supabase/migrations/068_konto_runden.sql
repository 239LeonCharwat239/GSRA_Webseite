-- =========================================================
-- GSRA – 068: Runden im eigenen GSRA-Konto (Wunsch 05.12.)
-- =========================================================
-- „Runden im Konto – auf dem Handy und dem Laptop anschauen, mit 3D und Analyse, nicht nur am Renn-PC.“
-- Die App lädt jede gespeicherte Runde (auf Wunsch, Schalter in der App) in einen PRIVATEN Bereich des eigenen Kontos:
--  * Tabelle konto_runden: nur die Eckdaten (Strecke, Auto, Datum, Rundenzeit, gültig) – zum Auflisten;
--  * Speicher „runden“: je Runde eine Datei <Nutzer-ID>/runde-<id>.bin mit den Messpunkten (gepackt, höchstens 1,5 MB).
-- Abgesichert:
--  * jede Person sieht, lädt und löscht NUR ihre eigenen Runden – auch Admins lesen nicht mit; Gesperrte gar nicht;
--  * Anlegen nur über die geprüfte Funktion konto_runde_anlegen (angemeldet, Zwei-Faktor bestätigt falls eingerichtet,
--    nicht gesperrt, Texte ohne Steuerzeichen, Zahlen in sinnvollen Grenzen), höchstens 300 Runden je Person und
--    120 neue je Stunde; dieselbe Runde zweimal ergibt keinen zweiten Eintrag;
--  * Datei hochladen nur in den eigenen Ordner, fester Name, nur zu einer eigenen, vorhandenen Runde, nur einmal
--    (kein Überschreiben, kein Ändern);
--  * Gäste ausgeschlossen. Keine Namen anderer Fahrer – nur die eigenen Messwerte.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

create table if not exists public.konto_runden (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  strecke text not null,
  fahrzeug text,
  laenge_m real,
  datum timestamptz not null,
  nr integer not null default 0,
  zeit double precision not null,
  gueltig boolean not null default false,
  punkte integer not null,
  created_at timestamptz not null default now()
);

-- Grenzen (auch, falls die Tabelle schon ohne sie angelegt war)
alter table public.konto_runden drop constraint if exists konto_runden_strecke;
alter table public.konto_runden add constraint konto_runden_strecke check (char_length(strecke) between 1 and 120 and strecke !~ '[[:cntrl:]]');
alter table public.konto_runden drop constraint if exists konto_runden_fahrzeug;
alter table public.konto_runden add constraint konto_runden_fahrzeug check (fahrzeug is null or (char_length(fahrzeug) between 1 and 120 and fahrzeug !~ '[[:cntrl:]]'));
alter table public.konto_runden drop constraint if exists konto_runden_laenge;
alter table public.konto_runden add constraint konto_runden_laenge check (laenge_m is null or (laenge_m >= 200 and laenge_m <= 40000));
alter table public.konto_runden drop constraint if exists konto_runden_zeit;
alter table public.konto_runden add constraint konto_runden_zeit check (zeit >= 5 and zeit <= 3600);
alter table public.konto_runden drop constraint if exists konto_runden_nr;
alter table public.konto_runden add constraint konto_runden_nr check (nr between 0 and 100000);
alter table public.konto_runden drop constraint if exists konto_runden_punkte;
alter table public.konto_runden add constraint konto_runden_punkte check (punkte between 50 and 12000);
alter table public.konto_runden drop constraint if exists konto_runden_einmal;
alter table public.konto_runden add constraint konto_runden_einmal unique (user_id, strecke, datum, nr);

create index if not exists konto_runden_person on public.konto_runden (user_id, strecke, datum desc);

alter table public.konto_runden enable row level security;

-- Rechte: Gäste nichts; Angemeldete lesen und löschen (die Regeln unten beschränken auf eigene), schreiben nur über die Funktion
revoke all on public.konto_runden from public, anon;
revoke insert, update, truncate, references, trigger on public.konto_runden from authenticated;
grant select, delete on public.konto_runden to authenticated;

drop policy if exists "GSRA Konto-Runden gesperrt" on public.konto_runden;
create policy "GSRA Konto-Runden gesperrt" on public.konto_runden
  as restrictive for all to authenticated
  using (not public.is_banned());

-- wie alle Tabellen seit 019: ohne bestätigten Zwei-Faktor-Code (falls eingerichtet) kein Zugriff
drop policy if exists "GSRA Zwei-Faktor erforderlich" on public.konto_runden;
create policy "GSRA Zwei-Faktor erforderlich" on public.konto_runden
  as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

drop policy if exists "GSRA Konto-Runden nur eigene lesen" on public.konto_runden;
create policy "GSRA Konto-Runden nur eigene lesen" on public.konto_runden
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "GSRA Konto-Runden nur eigene löschen" on public.konto_runden;
create policy "GSRA Konto-Runden nur eigene löschen" on public.konto_runden
  for delete to authenticated
  using (user_id = auth.uid());

-- Runde anlegen (nur die Eckdaten) – liefert die Nummer für den Dateinamen; schon vorhanden → dieselbe Nummer, neu = false
create or replace function public.konto_runde_anlegen(
  _strecke text, _fahrzeug text, _laenge_m real, _datum timestamptz, _nr integer, _zeit double precision, _gueltig boolean, _punkte integer)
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
  -- je Person nacheinander (Grenzen zählen sonst bei gleichzeitigen Aufrufen doppelt)
  perform pg_advisory_xact_lock(hashtext('konto_runden:' || _me::text));
  select r.id into _id from public.konto_runden r
    where r.user_id = _me and r.strecke = _s and r.datum = _datum and r.nr = coalesce(_nr, 0);
  if _id is not null then
    return query select _id, false;
    return;
  end if;
  if (select count(*) from public.konto_runden r where r.user_id = _me) >= 300 then
    raise exception 'Höchstens 300 Runden im Konto – bitte lösche ältere Runden.';
  end if;
  if (select count(*) from public.konto_runden r where r.user_id = _me and r.created_at > now() - interval '1 hour') >= 120 then
    raise exception 'Zu viele Runden in kurzer Zeit – bitte versuche es später noch einmal.';
  end if;
  insert into public.konto_runden (user_id, strecke, fahrzeug, laenge_m, datum, nr, zeit, gueltig, punkte)
    values (_me, _s, _f, _laenge_m, _datum, coalesce(_nr, 0), _zeit, coalesce(_gueltig, false), _punkte)
    returning id into _id;
  return query select _id, true;
end;
$$;

revoke execute on function public.konto_runde_anlegen(text, text, real, timestamptz, integer, double precision, boolean, integer) from public, anon;
grant execute on function public.konto_runde_anlegen(text, text, real, timestamptz, integer, double precision, boolean, integer) to authenticated;

-- ---------------------------------------------------------
-- Speicher „runden“: privat, höchstens 1,5 MB je Datei, nur Binärdateien
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('runden', 'runden', false, 1572864, array['application/octet-stream'])
on conflict (id) do update
  set public = false,
      file_size_limit = 1572864,
      allowed_mime_types = array['application/octet-stream'];

-- Lesen und Löschen: nur der eigene Ordner, nicht gesperrt
create or replace function public.konto_runde_datei_erlaubt(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(_name, '') = '' or public.is_banned() then return false; end if;
  return split_part(_name, '/', 1) = auth.uid()::text;
end;
$$;

-- Hochladen: eigener Ordner, Name runde-<Nummer>.bin, die Nummer gehört zu einer eigenen Runde, Zwei-Faktor
create or replace function public.konto_runde_hochladen_erlaubt(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _treffer text[];
begin
  if _me is null or public.is_banned() or not public.mfa_ok() then return false; end if;
  _treffer := regexp_match(coalesce(_name, ''), '^' || _me::text || '/runde-([0-9]{1,18})\.bin$');
  if _treffer is null then return false; end if;
  -- nur einmal je Runde (kein zweites Objekt unter demselben Namen, auch ohne den Eindeutigkeits-Index des Speichers)
  if exists (select 1 from storage.objects o where o.bucket_id = 'runden' and o.name = _name) then return false; end if;
  return exists (select 1 from public.konto_runden r where r.id = _treffer[1]::bigint and r.user_id = _me);
end;
$$;

revoke execute on function public.konto_runde_datei_erlaubt(text) from public, anon;
revoke execute on function public.konto_runde_hochladen_erlaubt(text) from public, anon;
grant execute on function public.konto_runde_datei_erlaubt(text) to authenticated;
grant execute on function public.konto_runde_hochladen_erlaubt(text) to authenticated;

drop policy if exists "GSRA Konto-Runden Dateien nur eigene (Sperre)" on storage.objects;
create policy "GSRA Konto-Runden Dateien nur eigene (Sperre)" on storage.objects
  as restrictive for select
  using (bucket_id <> 'runden' or public.konto_runde_datei_erlaubt(name));

drop policy if exists "GSRA Konto-Runden Dateien lesen" on storage.objects;
create policy "GSRA Konto-Runden Dateien lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'runden' and public.konto_runde_datei_erlaubt(name));

drop policy if exists "GSRA Konto-Runden Dateien hochladen (Sperre)" on storage.objects;
create policy "GSRA Konto-Runden Dateien hochladen (Sperre)" on storage.objects
  as restrictive for insert
  with check (bucket_id <> 'runden' or public.konto_runde_hochladen_erlaubt(name));

drop policy if exists "GSRA Konto-Runden Dateien hochladen" on storage.objects;
create policy "GSRA Konto-Runden Dateien hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'runden' and public.konto_runde_hochladen_erlaubt(name));

drop policy if exists "GSRA Konto-Runden Dateien nicht ändern" on storage.objects;
create policy "GSRA Konto-Runden Dateien nicht ändern" on storage.objects
  as restrictive for update
  using (bucket_id <> 'runden');

drop policy if exists "GSRA Konto-Runden Dateien löschen (Sperre)" on storage.objects;
create policy "GSRA Konto-Runden Dateien löschen (Sperre)" on storage.objects
  as restrictive for delete
  using (bucket_id <> 'runden' or public.konto_runde_datei_erlaubt(name));

drop policy if exists "GSRA Konto-Runden Dateien löschen" on storage.objects;
create policy "GSRA Konto-Runden Dateien löschen" on storage.objects
  for delete to authenticated
  using (bucket_id = 'runden' and public.konto_runde_datei_erlaubt(name));

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Konto-Runden 068' as pruefung,
       case when (select relrowsecurity from pg_class where oid = 'public.konto_runden'::regclass)
             and to_regprocedure('public.konto_runde_anlegen(text,text,real,timestamptz,integer,double precision,boolean,integer)') is not null
             and to_regprocedure('public.konto_runde_hochladen_erlaubt(text)') is not null
             and exists (select 1 from storage.buckets where id = 'runden' and not public and file_size_limit <= 1572864)
             and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'konto_runden'
                  and policyname like 'GSRA Konto-Runden%') = 3
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'konto_runden'
                  and policyname = 'GSRA Zwei-Faktor erforderlich' and permissive = 'RESTRICTIVE')
             and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                  and policyname like 'GSRA Konto-Runden Dateien%') = 7
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ausgeschlossen',
       case when not has_function_privilege('anon', 'public.konto_runde_anlegen(text,text,real,timestamptz,integer,double precision,boolean,integer)', 'execute')
             and not has_function_privilege('anon', 'public.konto_runde_hochladen_erlaubt(text)', 'execute')
             and not has_table_privilege('anon', 'public.konto_runden', 'select')
            then 'ja' else 'NEIN' end
union all
select 'Schreiben nur über die Funktion',
       case when not has_table_privilege('authenticated', 'public.konto_runden', 'insert')
             and not has_table_privilege('authenticated', 'public.konto_runden', 'update')
            then 'ja' else 'NEIN' end;
