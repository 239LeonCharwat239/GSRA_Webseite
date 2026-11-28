-- =========================================================
-- GSRA – 063: Sitzungs-Aufzeichnungen im eigenen GSRA-Konto (Wunsch 29.11.)
-- =========================================================
-- Gefahren wird auf einem Rechner, ausgewertet auf einem anderen – ohne gemeinsamen Ordner. Die App lädt eine
-- Aufzeichnung (.gsra) deshalb auf Wunsch in einen PRIVATEN Speicher des eigenen Kontos; auf dem anderen Rechner holt
-- die App sie mit derselben Anmeldung wieder ab (abspielen oder auf den PC speichern).
-- Abgesichert:
--  * eigener Speicher „aufzeichnungen“, nicht öffentlich, höchstens 50 MB je Datei, nur Binärdateien;
--  * jede Person sieht, lädt und löscht NUR ihren eigenen Ordner (<Nutzer-ID>/…) – auch Admins lesen nicht mit;
--  * Hochladen nur angemeldet, Zwei-Faktor bestätigt (falls eingerichtet), nicht gesperrt, Dateiname
--    „aufzeichnung-<Buchstaben/Ziffern/Bindestriche>.gsra“, höchstens 20 Dateien je Person;
--  * kein Überschreiben (kein Ändern), Gäste ausgeschlossen.
-- Die Datei enthält die Namen der Fahrer der Sitzung (Sitzungsinfo von iRacing) – deshalb nur privat.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aufzeichnungen', 'aufzeichnungen', false, 52428800, array['application/octet-stream', 'application/gzip'])
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['application/octet-stream', 'application/gzip'];

-- Lesen und Löschen: nur der eigene Ordner, nicht gesperrt
create or replace function public.aufzeichnung_erlaubt(_name text)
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

-- Hochladen: eigener Ordner, fester Dateiname, Zwei-Faktor, höchstens 20 Dateien
create or replace function public.aufzeichnung_hochladen_erlaubt(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
begin
  if _me is null or public.is_banned() or not public.mfa_ok() then return false; end if;
  if coalesce(_name, '') !~ ('^' || _me::text || '/aufzeichnung-[A-Za-z0-9-]{1,80}\.gsra$') then return false; end if;
  return (select count(*) from storage.objects
           where bucket_id = 'aufzeichnungen' and split_part(name, '/', 1) = _me::text) < 20;
end;
$$;

revoke execute on function public.aufzeichnung_erlaubt(text) from public, anon;
revoke execute on function public.aufzeichnung_hochladen_erlaubt(text) from public, anon;
grant execute on function public.aufzeichnung_erlaubt(text) to authenticated;
grant execute on function public.aufzeichnung_hochladen_erlaubt(text) to authenticated;

-- Lesen (und Herunterladen): nur der eigene Ordner – auch nicht auflistbar für andere
drop policy if exists "GSRA Aufzeichnungen nur eigene (Sperre)" on storage.objects;
create policy "GSRA Aufzeichnungen nur eigene (Sperre)" on storage.objects
  as restrictive for select
  using (bucket_id <> 'aufzeichnungen' or public.aufzeichnung_erlaubt(name));

drop policy if exists "GSRA Aufzeichnungen lesen" on storage.objects;
create policy "GSRA Aufzeichnungen lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'aufzeichnungen' and public.aufzeichnung_erlaubt(name));

-- Hochladen
drop policy if exists "GSRA Aufzeichnungen hochladen (Sperre)" on storage.objects;
create policy "GSRA Aufzeichnungen hochladen (Sperre)" on storage.objects
  as restrictive for insert
  with check (bucket_id <> 'aufzeichnungen' or public.aufzeichnung_hochladen_erlaubt(name));

drop policy if exists "GSRA Aufzeichnungen hochladen" on storage.objects;
create policy "GSRA Aufzeichnungen hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'aufzeichnungen' and public.aufzeichnung_hochladen_erlaubt(name));

-- Kein Ändern/Überschreiben
drop policy if exists "GSRA Aufzeichnungen nicht ändern" on storage.objects;
create policy "GSRA Aufzeichnungen nicht ändern" on storage.objects
  as restrictive for update
  using (bucket_id <> 'aufzeichnungen');

-- Löschen: nur eigene
drop policy if exists "GSRA Aufzeichnungen löschen (Sperre)" on storage.objects;
create policy "GSRA Aufzeichnungen löschen (Sperre)" on storage.objects
  as restrictive for delete
  using (bucket_id <> 'aufzeichnungen' or public.aufzeichnung_erlaubt(name));

drop policy if exists "GSRA Aufzeichnungen löschen" on storage.objects;
create policy "GSRA Aufzeichnungen löschen" on storage.objects
  for delete to authenticated
  using (bucket_id = 'aufzeichnungen' and public.aufzeichnung_erlaubt(name));

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Aufzeichnungen 063' as pruefung,
       case when exists (select 1 from storage.buckets where id = 'aufzeichnungen' and not public and file_size_limit <= 52428800)
             and to_regprocedure('public.aufzeichnung_hochladen_erlaubt(text)') is not null
             and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                  and policyname like 'GSRA Aufzeichnungen%') = 7
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ausgeschlossen',
       case when not has_function_privilege('anon', 'public.aufzeichnung_hochladen_erlaubt(text)', 'execute')
             and not has_function_privilege('anon', 'public.aufzeichnung_erlaubt(text)', 'execute') then 'ja' else 'NEIN' end;
