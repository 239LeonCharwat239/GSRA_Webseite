-- =========================================================
-- GSRA – 069: Vergleich per Link teilen, Notizen für den Coach (Wunsch 07.12.)
-- =========================================================
-- „Notizen für den Coach und gemeinsames Ansehen – Strecke, Diagramme und alles teilen, direkt im GSRA-Messenger
-- und mit einem Link für WhatsApp, Discord …“
-- Die App packt die beiden Runden eines Vergleichs (Referenz und eigene Runde, je höchstens 1,5 MB gepackt) und legt
-- sie als geteilten Vergleich ab. Der Link enthält eine zufällige, nicht erratbare Kennung (uuid).
--  * Tabelle vergleich_freigaben: Eckdaten und die beiden gepackten Runden; gültig 30 Tage;
--  * Tabelle vergleich_notizen: Notizen an einer Stelle der Runde (Coach und Fahrer), höchstens 500 Zeichen.
-- Abgesichert:
--  * Anlegen nur über vergleich_teilen (angemeldet, Zwei-Faktor bestätigt falls eingerichtet, nicht gesperrt,
--    Texte ohne Steuer- und Richtungszeichen, Rundendaten nur gepackt (gzip) und höchstens 1,5 MB je Runde),
--    höchstens 10 aktive geteilte Vergleiche je Person; abgelaufene werden dabei aufgeräumt;
--  * Ansehen nur mit der Kennung (vergleich_holen): „alle mit dem Link“ auch ohne Anmeldung, „nur GSRA-Mitglieder“ nur
--    angemeldet; Gesperrte nie; abgelaufene nie. Auflisten fremder Vergleiche geht nicht – auch Admins nicht;
--  * Notizen schreiben nur angemeldet (mit Link), höchstens 40 je Person und Vergleich, 100 je Vergleich, 60 je Stunde;
--    Namen der Schreibenden sehen nur Angemeldete; löschen dürfen Schreibende, wer geteilt hat und das Moderationsteam;
--  * direkt schreiben oder ändern geht in keiner der beiden Tabellen.
-- Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

create table if not exists public.vergleich_freigaben (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  strecke text not null,
  fahrzeug text,
  laenge_m real,
  ref_info text not null,
  ref_zeit double precision not null,
  ref_daten bytea not null,
  du_info text not null,
  du_zeit double precision not null,
  du_daten bytea not null,
  nur_mitglieder boolean not null default false,
  gueltig_bis timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now()
);

alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_strecke;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_strecke check (char_length(strecke) between 1 and 120 and strecke !~ '[[:cntrl:]]');
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_fahrzeug;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_fahrzeug check (fahrzeug is null or (char_length(fahrzeug) between 1 and 120 and fahrzeug !~ '[[:cntrl:]]'));
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_laenge;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_laenge check (laenge_m is null or (laenge_m >= 200 and laenge_m <= 40000));
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_info;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_info check (
  char_length(ref_info) between 1 and 160 and ref_info !~ '[[:cntrl:]]' and char_length(du_info) between 1 and 160 and du_info !~ '[[:cntrl:]]');
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_zeit;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_zeit check (ref_zeit >= 5 and ref_zeit <= 3600 and du_zeit >= 5 and du_zeit <= 3600);
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_daten;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_daten check (
  octet_length(ref_daten) between 18 and 1572864 and substring(ref_daten from 1 for 2) = '\x1f8b'::bytea
  and octet_length(du_daten) between 18 and 1572864 and substring(du_daten from 1 for 2) = '\x1f8b'::bytea);
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_frist;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_frist check (gueltig_bis <= created_at + interval '121 days'); -- 074: angehängt an eine Coaching-Buchung länger als 30 Tage

create index if not exists vergleich_freigaben_person on public.vergleich_freigaben (user_id, created_at desc);
create index if not exists vergleich_freigaben_ablauf on public.vergleich_freigaben (gueltig_bis);

create table if not exists public.vergleich_notizen (
  id bigint generated always as identity primary key,
  freigabe_id uuid not null references public.vergleich_freigaben (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stelle real not null,
  text text not null,
  created_at timestamptz not null default now()
);

alter table public.vergleich_notizen drop constraint if exists vergleich_notizen_stelle;
alter table public.vergleich_notizen add constraint vergleich_notizen_stelle check (stelle >= 0 and stelle <= 1);
-- Zeilenumbrüche erlaubt, andere Steuerzeichen und Richtungszeichen (Text „umdrehen“) nicht
alter table public.vergleich_notizen drop constraint if exists vergleich_notizen_text;
alter table public.vergleich_notizen add constraint vergleich_notizen_text check (
  char_length(btrim(text)) between 1 and 500 and text !~ '[\x01-\x09\x0b-\x1f\x7f‪-‮⁦-⁩]');

create index if not exists vergleich_notizen_freigabe on public.vergleich_notizen (freigabe_id, stelle);
create index if not exists vergleich_notizen_person on public.vergleich_notizen (user_id, created_at desc);

alter table public.vergleich_freigaben enable row level security;
alter table public.vergleich_notizen enable row level security;

-- Rechte: Gäste nichts; Angemeldete lesen und löschen NUR die eigenen geteilten Vergleiche (Regeln unten);
-- Notizen gar nicht direkt (nur über die Funktionen). Schreiben, Ändern: nirgends direkt.
revoke all on public.vergleich_freigaben from public, anon;
revoke insert, update, truncate, references, trigger on public.vergleich_freigaben from authenticated;
grant select, delete on public.vergleich_freigaben to authenticated;
revoke all on public.vergleich_notizen from public, anon, authenticated;

drop policy if exists "GSRA Vergleich teilen gesperrt" on public.vergleich_freigaben;
create policy "GSRA Vergleich teilen gesperrt" on public.vergleich_freigaben
  as restrictive for all to authenticated
  using (not public.is_banned());

drop policy if exists "GSRA Zwei-Faktor erforderlich" on public.vergleich_freigaben;
create policy "GSRA Zwei-Faktor erforderlich" on public.vergleich_freigaben
  as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

drop policy if exists "GSRA Vergleich teilen nur eigene lesen" on public.vergleich_freigaben;
create policy "GSRA Vergleich teilen nur eigene lesen" on public.vergleich_freigaben
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "GSRA Vergleich teilen nur eigene löschen" on public.vergleich_freigaben;
create policy "GSRA Vergleich teilen nur eigene löschen" on public.vergleich_freigaben
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "GSRA Vergleich-Notizen gesperrt" on public.vergleich_notizen;
create policy "GSRA Vergleich-Notizen gesperrt" on public.vergleich_notizen
  as restrictive for all to authenticated
  using (not public.is_banned());

drop policy if exists "GSRA Zwei-Faktor erforderlich" on public.vergleich_notizen;
create policy "GSRA Zwei-Faktor erforderlich" on public.vergleich_notizen
  as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- ---------------------------------------------------------
-- Prüfen, ob die aufrufende Person einen geteilten Vergleich sehen darf (wirft mit verständlicher Meldung)
-- ---------------------------------------------------------
create or replace function public.vergleich_sichtbar(_id uuid)
returns public.vergleich_freigaben
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _f public.vergleich_freigaben;
begin
  -- Zwei-Faktor zuerst: is_banned() zählt eine Sitzung ohne bestätigten Code auch als gesperrt (Meldung wäre irreführend)
  if auth.uid() is not null and not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if auth.uid() is not null and public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _f from public.vergleich_freigaben f where f.id = _id and f.gueltig_bis > now();
  -- nicht vorhanden und abgelaufen: dieselbe Meldung (verrät nichts)
  if _f.id is null then raise exception 'Dieser Vergleich ist nicht (mehr) verfügbar.'; end if;
  if _f.nur_mitglieder and auth.uid() is null then raise exception 'Dieser Vergleich ist nur für angemeldete GSRA-Mitglieder – bitte melde dich an.'; end if;
  return _f;
end;
$$;

revoke execute on function public.vergleich_sichtbar(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- Teilen: liefert die Kennung für den Link
-- ---------------------------------------------------------
create or replace function public.vergleich_teilen(
  _strecke text, _fahrzeug text, _laenge_m real,
  _ref_info text, _ref_zeit double precision, _ref_daten text,
  _du_info text, _du_zeit double precision, _du_daten text,
  _nur_mitglieder boolean)
returns uuid
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _s text := btrim(coalesce(_strecke, ''));
  _f text := nullif(btrim(coalesce(_fahrzeug, '')), '');
  _ri text := btrim(coalesce(_ref_info, ''));
  _di text := btrim(coalesce(_du_info, ''));
  _rd bytea;
  _dd bytea;
  _id uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if char_length(_s) not between 1 and 120 or _s ~ '[[:cntrl:]]' then raise exception 'Ungültige Strecke.'; end if;
  if _f is not null and (char_length(_f) > 120 or _f ~ '[[:cntrl:]]') then raise exception 'Ungültiges Fahrzeug.'; end if;
  if _laenge_m is not null and not (_laenge_m >= 200 and _laenge_m <= 40000) then raise exception 'Ungültige Streckenlänge.'; end if;
  if char_length(_ri) not between 1 and 160 or _ri ~ '[[:cntrl:]]' or char_length(_di) not between 1 and 160 or _di ~ '[[:cntrl:]]' then
    raise exception 'Ungültige Beschreibung der Runden.';
  end if;
  if _ref_zeit is null or not (_ref_zeit >= 5 and _ref_zeit <= 3600) or _du_zeit is null or not (_du_zeit >= 5 and _du_zeit <= 3600) then
    raise exception 'Ungültige Rundenzeit.';
  end if;
  -- höchstens 1,5 MB je Runde (Base64 ist ein Drittel länger) – vor dem Entpacken prüfen
  if coalesce(char_length(_ref_daten), 0) > 2097200 or coalesce(char_length(_du_daten), 0) > 2097200 then
    raise exception 'Die Runden sind zu groß zum Teilen.';
  end if;
  begin
    _rd := decode(_ref_daten, 'base64');
    _dd := decode(_du_daten, 'base64');
  exception when others then
    raise exception 'Ungültige Rundendaten.';
  end;
  if _rd is null or _dd is null or octet_length(_rd) not between 18 and 1572864 or octet_length(_dd) not between 18 and 1572864
     or substring(_rd from 1 for 2) <> '\x1f8b'::bytea or substring(_dd from 1 for 2) <> '\x1f8b'::bytea then
    raise exception 'Ungültige Rundendaten.';
  end if;
  -- je Person nacheinander (Grenzen zählen sonst bei gleichzeitigen Aufrufen doppelt)
  perform pg_advisory_xact_lock(hashtext('vergleich_teilen:' || _me::text));
  -- Abgelaufene aufräumen (alle – sie sind ohnehin nicht mehr erreichbar)
  delete from public.vergleich_freigaben f where f.gueltig_bis < now();
  if (select count(*) from public.vergleich_freigaben f where f.user_id = _me) >= 10 then
    raise exception 'Höchstens 10 geteilte Vergleiche gleichzeitig – bitte lösche einen älteren.';
  end if;
  insert into public.vergleich_freigaben (user_id, strecke, fahrzeug, laenge_m, ref_info, ref_zeit, ref_daten, du_info, du_zeit, du_daten, nur_mitglieder)
    values (_me, _s, _f, _laenge_m, _ri, _ref_zeit, _rd, _di, _du_zeit, _dd, coalesce(_nur_mitglieder, false))
    returning id into _id;
  return _id;
end;
$$;

revoke execute on function public.vergleich_teilen(text, text, real, text, double precision, text, text, double precision, text, boolean) from public, anon;
grant execute on function public.vergleich_teilen(text, text, real, text, double precision, text, text, double precision, text, boolean) to authenticated;

-- ---------------------------------------------------------
-- Ansehen (mit Kennung aus dem Link) – auch für Gäste, wenn „alle mit dem Link“
-- ---------------------------------------------------------
create or replace function public.vergleich_holen(_id uuid)
returns table (strecke text, fahrzeug text, laenge_m real, ref_info text, ref_zeit double precision, ref_daten text,
               du_info text, du_zeit double precision, du_daten text, nur_mitglieder boolean, gueltig_bis timestamptz,
               created_at timestamptz, eigen boolean)
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _f public.vergleich_freigaben := public.vergleich_sichtbar(_id);
begin
  return query select _f.strecke, _f.fahrzeug, _f.laenge_m, _f.ref_info, _f.ref_zeit, replace(encode(_f.ref_daten, 'base64'), E'\n', ''),
    _f.du_info, _f.du_zeit, replace(encode(_f.du_daten, 'base64'), E'\n', ''), _f.nur_mitglieder, _f.gueltig_bis, _f.created_at,
    coalesce(_f.user_id = auth.uid(), false);
end;
$$;

revoke execute on function public.vergleich_holen(uuid) from public;
grant execute on function public.vergleich_holen(uuid) to anon, authenticated;

-- Eigene geteilte Vergleiche (ohne Rundendaten) mit Zahl der Notizen – neueste zuerst
create or replace function public.vergleich_meine()
returns table (id uuid, strecke text, fahrzeug text, ref_zeit double precision, du_zeit double precision, nur_mitglieder boolean,
               gueltig_bis timestamptz, created_at timestamptz, notizen integer)
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query select f.id, f.strecke, f.fahrzeug, f.ref_zeit, f.du_zeit, f.nur_mitglieder, f.gueltig_bis, f.created_at,
      (select count(*)::integer from public.vergleich_notizen n where n.freigabe_id = f.id)
    from public.vergleich_freigaben f
    where f.user_id = auth.uid() and f.gueltig_bis > now()
    order by f.created_at desc
    limit 10;
end;
$$;

revoke execute on function public.vergleich_meine() from public, anon;
grant execute on function public.vergleich_meine() to authenticated;

-- ---------------------------------------------------------
-- Notizen
-- ---------------------------------------------------------
-- Lesen: wer den Vergleich sehen darf. Namen nur für Angemeldete (Gäste sehen „Fahrer“ bzw. „Coach“ in der App).
create or replace function public.vergleich_notizen_holen(_id uuid)
returns table (id bigint, stelle real, text text, von text, vom_ersteller boolean, eigen boolean, loeschbar boolean, created_at timestamptz)
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _f public.vergleich_freigaben := public.vergleich_sichtbar(_id);
  _me uuid := auth.uid();
  _mod boolean := _me is not null and public.is_moderator();
begin
  return query select n.id, n.stelle, n.text,
      case when _me is null then null else (select p.username from public.profiles p where p.id = n.user_id) end,
      n.user_id = _f.user_id, coalesce(n.user_id = _me, false),
      coalesce(n.user_id = _me or _f.user_id = _me or _mod, false), n.created_at
    from public.vergleich_notizen n
    where n.freigabe_id = _f.id
    order by n.stelle, n.created_at
    limit 100;
end;
$$;

revoke execute on function public.vergleich_notizen_holen(uuid) from public;
grant execute on function public.vergleich_notizen_holen(uuid) to anon, authenticated;

create or replace function public.vergleich_notiz_schreiben(_id uuid, _stelle real, _text text)
returns bigint
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _t text := btrim(coalesce(_text, ''));
  _f public.vergleich_freigaben;
  _nid bigint;
begin
  if _me is null then raise exception 'Bitte melde dich an, um Notizen zu schreiben.'; end if;
  _f := public.vergleich_sichtbar(_id); -- gesperrt, Zwei-Faktor, abgelaufen, nicht vorhanden
  if _stelle is null or not (_stelle >= 0 and _stelle <= 1) then raise exception 'Ungültige Stelle.'; end if;
  if char_length(_t) not between 1 and 500 then raise exception 'Eine Notiz hat 1 bis 500 Zeichen.'; end if;
  if _t ~ '[\x01-\x09\x0b-\x1f\x7f‪-‮⁦-⁩]' then raise exception 'Die Notiz enthält unerlaubte Zeichen.'; end if;
  perform pg_advisory_xact_lock(hashtext('vergleich_notiz:' || _me::text));
  if (select count(*) from public.vergleich_notizen n where n.user_id = _me and n.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Zu viele Notizen in kurzer Zeit – bitte versuche es später noch einmal.';
  end if;
  if (select count(*) from public.vergleich_notizen n where n.freigabe_id = _f.id and n.user_id = _me) >= 40 then
    raise exception 'Höchstens 40 Notizen je Person in einem Vergleich.';
  end if;
  if (select count(*) from public.vergleich_notizen n where n.freigabe_id = _f.id) >= 100 then
    raise exception 'Dieser Vergleich hat schon 100 Notizen.';
  end if;
  insert into public.vergleich_notizen (freigabe_id, user_id, stelle, text) values (_f.id, _me, _stelle, _t) returning id into _nid;
  return _nid;
end;
$$;

revoke execute on function public.vergleich_notiz_schreiben(uuid, real, text) from public, anon;
grant execute on function public.vergleich_notiz_schreiben(uuid, real, text) to authenticated;

-- Löschen: wer sie geschrieben hat, wer den Vergleich geteilt hat, das Moderationsteam (Zwei-Faktor)
create or replace function public.vergleich_notiz_loeschen(_notiz bigint)
returns boolean
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _n public.vergleich_notizen;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _n from public.vergleich_notizen n where n.id = _notiz;
  if _n.id is null then return false; end if;
  if _n.user_id <> _me and not public.is_moderator()
     and not exists (select 1 from public.vergleich_freigaben f where f.id = _n.freigabe_id and f.user_id = _me) then
    raise exception 'Diese Notiz darfst du nicht löschen.';
  end if;
  delete from public.vergleich_notizen n where n.id = _n.id;
  return true;
end;
$$;

revoke execute on function public.vergleich_notiz_loeschen(bigint) from public, anon;
grant execute on function public.vergleich_notiz_loeschen(bigint) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Vergleich teilen 069' as pruefung,
       case when (select relrowsecurity from pg_class where oid = 'public.vergleich_freigaben'::regclass)
             and (select relrowsecurity from pg_class where oid = 'public.vergleich_notizen'::regclass)
             and to_regprocedure('public.vergleich_teilen(text,text,real,text,double precision,text,text,double precision,text,boolean)') is not null
             and to_regprocedure('public.vergleich_holen(uuid)') is not null
             and to_regprocedure('public.vergleich_meine()') is not null
             and to_regprocedure('public.vergleich_notizen_holen(uuid)') is not null
             and to_regprocedure('public.vergleich_notiz_schreiben(uuid,real,text)') is not null
             and to_regprocedure('public.vergleich_notiz_loeschen(bigint)') is not null
             and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vergleich_freigaben'
                  and policyname like 'GSRA Vergleich teilen%') = 3
             and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('vergleich_freigaben', 'vergleich_notizen')
                  and policyname = 'GSRA Zwei-Faktor erforderlich' and permissive = 'RESTRICTIVE') = 2
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste: nur ansehen (mit Link)',
       case when not has_function_privilege('anon', 'public.vergleich_teilen(text,text,real,text,double precision,text,text,double precision,text,boolean)', 'execute')
             and not has_function_privilege('anon', 'public.vergleich_notiz_schreiben(uuid,real,text)', 'execute')
             and not has_function_privilege('anon', 'public.vergleich_notiz_loeschen(bigint)', 'execute')
             and not has_function_privilege('anon', 'public.vergleich_meine()', 'execute')
             and not has_function_privilege('anon', 'public.vergleich_sichtbar(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.vergleich_sichtbar(uuid)', 'execute')
             and has_function_privilege('anon', 'public.vergleich_holen(uuid)', 'execute')
             and not has_table_privilege('anon', 'public.vergleich_freigaben', 'select')
             and not has_table_privilege('anon', 'public.vergleich_notizen', 'select')
            then 'ja' else 'NEIN' end
union all
select 'Schreiben nur über die Funktionen',
       case when not has_table_privilege('authenticated', 'public.vergleich_freigaben', 'insert')
             and not has_table_privilege('authenticated', 'public.vergleich_freigaben', 'update')
             and not has_table_privilege('authenticated', 'public.vergleich_notizen', 'insert')
             and not has_table_privilege('authenticated', 'public.vergleich_notizen', 'select')
            then 'ja' else 'NEIN' end;
