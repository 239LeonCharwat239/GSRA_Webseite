-- =========================================================
-- GSRA – 077: Probezeit mit echtem Renningenieur – und nur einmal je Person (Wunsch 24.12.)
-- =========================================================
-- Fund: Die Probezeit aus 076 hing nur am Konto. Mit einer neuen E-Mail-Adresse ließ sie sich beliebig oft wiederholen.
--
--  1) Einmal je Person. Drei Spuren, jede nur als Prüfsumme mit geheimem Zusatz gespeichert (nicht zurückrechenbar):
--       E-Mail   – „name+1@…“ und Punkte bei Gmail zählen als dieselbe Adresse
--       PC       – die App schickt eine Prüfsumme der Windows-Kennung
--       iRacing  – die Kundennummer. Der wirksamste Schutz: Ein zweites iRacing-Konto kostet Geld.
--     Mehrere Personen an einem PC bleiben möglich (bis zu 3), jede mit eigenem iRacing-Konto. Läuft iRacing beim Start
--     noch nicht, meldet die App die Nummer nach; war sie schon benutzt, endet die Probezeit.
--     Die Spuren bleiben nach dem Löschen eines Kontos bestehen (sonst half „löschen und neu anmelden“) und verschwinden
--     nach 24 Monaten.
--  2) Renningenieur in der Probezeit: 0,15 $ einmalig für die ganzen 14 Tage (davon 0,10 $ für große Auswertungen).
--     Bisher galt der kleine Rahmen kostenloser Konten (0,03 $) – zu wenig, um ihn kennenzulernen. Was in der Probezeit
--     verbraucht wird, zählt danach nicht gegen den kostenlosen Rahmen.
--  3) Kostenbremse: alle Probezeiten zusammen höchstens 3 $ am Tag und 2 Cent je laufendem Abo.
--  4) Kostenübersicht: Probezeiten mit Kosten und wie viele danach ein Abo nehmen.
--
-- Alle Beträge lassen sich jederzeit ändern, zum Beispiel:
--   update public.gsra_werte set zahl = 0.30 where name = 'ki_probe';        -- mehr Renningenieur je Probezeit
--   update public.gsra_werte set zahl = 0 where name = 'ki_probe_tag';       -- Notbremse: Renningenieur nur mit Abo
-- Jemandem die Probezeit noch einmal erlauben (GSRA-ID einsetzen):
--   delete from public.probe_spuren where user_id = (select id from public.profiles where gsra_id = 123456);
--   delete from public.app_proben   where user_id = (select id from public.profiles where gsra_id = 123456);
-- Voraussetzung: 076. Darf mehrfach laufen (geänderte Beträge bleiben stehen). Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

insert into public.gsra_werte (name, zahl, notiz) values
  ('ki_probe',        0.15, 'US-Dollar für den Renningenieur je Probezeit (einmalig für die ganze Zeit)'),
  ('ki_probe_gross',  0.10, 'davon für Auswertungen mit dem großen Modell'),
  ('ki_probe_tag',    3,    'US-Dollar je Tag für alle Probezeiten zusammen (0 = Renningenieur in der Probezeit aus)'),
  ('ki_probe_je_abo', 0.02, 'US-Dollar je Tag und laufendem Abo, um die dieser Betrag wächst'),
  ('probe_je_pc',     3,    'So viele Probezeiten gehen auf einem PC, jede mit eigenem iRacing-Konto'),
  ('probe_monate',    24,   'So viele Monate wird gemerkt, dass die Probezeit genutzt wurde')
on conflict (name) do nothing;

-- ---------------------------------------------------------
-- 1) Spuren: nur Prüfsummen, für niemanden lesbar
-- ---------------------------------------------------------
create table if not exists public.probe_salz (
  eins boolean primary key default true check (eins),
  wert text not null check (length(wert) >= 60)
);
insert into public.probe_salz (wert) values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict (eins) do nothing;
alter table public.probe_salz enable row level security;
revoke all on public.probe_salz from public, anon, authenticated;

create table if not exists public.probe_spuren (
  id      bigint generated always as identity primary key,
  art     text not null check (art in ('mail', 'geraet', 'iracing')),
  spur    text not null check (spur ~ '^[0-9a-f]{64}$'),
  user_id uuid references auth.users(id) on delete set null, -- nach dem Löschen bleibt nur die Prüfsumme
  seit    timestamptz not null default now()
);
create index if not exists probe_spuren_suche on public.probe_spuren (art, spur);
create index if not exists probe_spuren_konto on public.probe_spuren (user_id) where user_id is not null;
create index if not exists probe_spuren_alter on public.probe_spuren (seit);
alter table public.probe_spuren enable row level security;
revoke all on public.probe_spuren from public, anon, authenticated;

-- Dieselbe Person mit anderer Schreibweise: Zusatz hinter „+“ und Punkte bei Gmail fallen weg
create or replace function public.probe_mail(_mail text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when t.name = '' or t.ort = '' then null
              when t.ort in ('gmail.com', 'googlemail.com') then replace(t.name, '.', '') || '@gmail.com'
              else t.name || '@' || t.ort end
    from (select coalesce(split_part(substring(lower(btrim(_mail)) from '^(.+)@[^@]+$'), '+', 1), '') as name,
                 coalesce(substring(lower(btrim(_mail)) from '@([^@]+)$'), '') as ort) t;
$$;
revoke execute on function public.probe_mail(text) from public, anon, authenticated;

create or replace function public.probe_spur(_art text, _wert text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select encode(sha256(convert_to(s.wert || ':' || _art || ':' || _wert, 'UTF8')), 'hex') from public.probe_salz s where _wert is not null;
$$;
revoke execute on function public.probe_spur(text, text) from public, anon, authenticated;

-- Eine Probezeit entsteht nur noch über die geprüfte Funktion unten. Würde 076 versehentlich noch einmal ausgeführt, käme
-- die alte Fassung ohne Prüfung zurück – sie scheitert dann an dieser Regel.
alter table public.app_proben add column if not exists geprueft boolean not null default true;
alter table public.app_proben alter column geprueft set default false;
alter table public.app_proben drop constraint if exists app_proben_geprueft;
alter table public.app_proben add constraint app_proben_geprueft check (geprueft);

drop function if exists public.app_probe_starten();
create or replace function public.app_probe_starten(_geraet text, _iracing text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _tage integer := floor(public.gsra_wert('probe_tage', 0))::integer;
  _m    text;
  _g    text;
  _i    text;
  _hier integer;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _tage < 1 then raise exception 'Zurzeit gibt es keine Probezeit.'; end if;
  if public.plan_of(_me) <> 'paddock' then raise exception 'Du hast schon ein Abo – alles ist freigeschaltet.'; end if;
  if coalesce(_geraet, '') !~ '^[0-9a-f]{64}$' then raise exception 'Die Probezeit startest du in der GSRA-App auf deinem PC.'; end if;
  if coalesce(_iracing, '') !~ '^[1-9][0-9]{0,9}$' then _iracing := null; end if;

  -- eine nach der anderen: Zwei Konten können sich nicht gleichzeitig vorbeidrängeln
  perform pg_advisory_xact_lock(hashtextextended('gsra-probe', 0));
  if exists (select 1 from public.app_proben p where p.user_id = _me) then raise exception 'Du hast die Probezeit schon genutzt.'; end if;
  delete from public.probe_spuren where seit < now() - make_interval(months => floor(public.gsra_wert('probe_monate', 24))::integer);

  _m := public.probe_spur('mail', public.probe_mail((select u.email::text from auth.users u where u.id = _me)));
  _g := public.probe_spur('geraet', _geraet);
  _i := public.probe_spur('iracing', _iracing);
  if _m is not null and exists (select 1 from public.probe_spuren s where s.art = 'mail' and s.spur = _m) then
    raise exception 'Mit deiner E-Mail-Adresse wurde die Probezeit schon genutzt.';
  end if;
  if _i is not null and exists (select 1 from public.probe_spuren s where s.art = 'iracing' and s.spur = _i) then
    raise exception 'Mit deinem iRacing-Konto wurde die Probezeit schon genutzt.';
  end if;
  _hier := (select count(*) from public.probe_spuren s where s.art = 'geraet' and s.spur = _g);
  if _hier >= greatest(1, floor(public.gsra_wert('probe_je_pc', 1))) then
    raise exception 'Auf diesem PC wurde die Probezeit schon genutzt.';
  elsif _hier > 0 and _i is null then
    raise exception 'Auf diesem PC wurde die Probezeit schon genutzt. Du fährst mit eigenem iRacing-Konto? Dann starte iRacing und drücke noch einmal.';
  end if;

  insert into public.app_proben (user_id, ende, geprueft) values (_me, now() + make_interval(days => _tage), true);
  insert into public.probe_spuren (art, spur, user_id)
    select x.art, x.spur, _me from (values ('mail', _m), ('geraet', _g), ('iracing', _i)) x(art, spur) where x.spur is not null;
  return public.app_zugang();
end;
$$;
revoke execute on function public.app_probe_starten(text, text) from public, anon;
grant execute on function public.app_probe_starten(text, text) to authenticated;

-- Die App meldet das iRacing-Konto, sobald iRacing läuft. Je Probezeit zählt das erste; ein Freund, der sich später am
-- selben PC anmeldet, ändert nichts.
create or replace function public.app_probe_iracing(_iracing text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _i  text;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if coalesce(_iracing, '') !~ '^[1-9][0-9]{0,9}$'
     or not exists (select 1 from public.app_proben p where p.user_id = _me and p.ende > now())
     or exists (select 1 from public.probe_spuren s where s.user_id = _me and s.art = 'iracing') then
    return public.app_zugang();
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-probe', 0));
  _i := public.probe_spur('iracing', _iracing);
  if exists (select 1 from public.probe_spuren s where s.art = 'iracing' and s.spur = _i and s.user_id is distinct from _me) then
    update public.app_proben set ende = now() where user_id = _me and ende > now();
    return public.app_zugang() || jsonb_build_object('beendet', 'iracing');
  end if;
  insert into public.probe_spuren (art, spur, user_id)
    select 'iracing', _i, _me where not exists (select 1 from public.probe_spuren s where s.user_id = _me and s.art = 'iracing');
  return public.app_zugang();
end;
$$;
revoke execute on function public.app_probe_iracing(text) from public, anon;
grant execute on function public.app_probe_iracing(text) to authenticated;

-- ---------------------------------------------------------
-- 2) Renningenieur in der Probezeit
-- ---------------------------------------------------------
alter table public.race_engineer_daily add column if not exists probe_usd numeric(12, 5) not null default 0;
-- je Person und Tag: der Anteil aus der Probezeit (er zählt danach nicht gegen den kostenlosen Rahmen oder das Abo)
alter table public.race_engineer_costs add column if not exists probe_usd numeric(10, 5) not null default 0;
alter table public.race_engineer_costs drop constraint if exists race_engineer_costs_probe;
alter table public.race_engineer_costs add constraint race_engineer_costs_probe check (probe_usd >= 0 and probe_usd <= usd);

-- Welcher Rahmen gilt für diese Person? Admins testen mit dem vollen Rahmen, eine laufende Probezeit hat ihren eigenen
create or replace function public.race_engineer_plan(_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when exists (select 1 from public.profiles x where x.id = _user and x.role = 'admin') then 'pole_plus'
              when p.plan = 'paddock' and exists (select 1 from public.app_proben a where a.user_id = _user and a.ende > now()) then 'probe'
              else p.plan end
    from (select public.plan_of(_user) as plan) p;
$$;
revoke execute on function public.race_engineer_plan(uuid) from public, anon, authenticated;

-- Was alle Probezeiten zusammen an einem Tag kosten dürfen: fester Betrag und ein Anteil je laufendem Abo
create or replace function public.race_engineer_pot_probe(_tag date, out usd numeric, out gross_usd numeric)
language sql
stable
security definer
set search_path = public
as $$
  select x.summe, round(x.summe * 0.7, 4)
    from (select case when public.gsra_wert('ki_probe_tag', 0) > 0
                      then public.gsra_wert('ki_probe_tag', 0) + public.gsra_wert('ki_probe_je_abo', 0)
                           * coalesce((select d.abos from public.race_engineer_daily d where d.tag = _tag), 0)
                      else 0 end as summe) x;
$$;
revoke execute on function public.race_engineer_pot_probe(date) from public, anon, authenticated;

-- Kosten buchen: bei der Person und im gemeinsamen Betrag ihrer Stufe
create or replace function public.race_engineer_buchen(_user uuid, _usd numeric, _plan text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.race_engineer_book(_user, _usd, _plan = 'paddock');
  insert into public.race_engineer_daily as d (tag, probe_usd)
    select (now() at time zone 'utc')::date, _usd where _plan = 'probe'
    on conflict (tag) do update set probe_usd = d.probe_usd + excluded.probe_usd;
  update public.race_engineer_costs c set probe_usd = c.probe_usd + _usd
   where _plan = 'probe' and c.user_id = _user and c.tag = (now() at time zone 'utc')::date;
$$;
revoke execute on function public.race_engineer_buchen(uuid, numeric, text) from public, anon, authenticated;

-- Freigabe: wie in 076, dazu die Probezeit mit eigenem Rahmen und eigenem Tagesbetrag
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
  _topf   record;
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
  delete from public.race_engineer_costs where user_id = _me and tag < _tag - 90;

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

  -- Kostenrahmen: eigene Kosten der letzten 30 Tage, im Team dazu die Summe aller Mitglieder
  _plan := public.race_engineer_plan(_me);
  _frei := _plan in ('paddock', 'probe');
  if _plan = 'probe' then
    -- einmaliger Betrag für die ganze Probezeit
    _l.usd := public.gsra_wert('ki_probe', 0);
    _l.gross_usd := public.gsra_wert('ki_probe_gross', 0);
    select coalesce(sum(probe_usd), 0) into _eigen from public.race_engineer_costs where user_id = _me;
  else
    select * into _l from public.race_engineer_limits where name = _plan;
    select coalesce(sum(usd - probe_usd), 0) into _eigen from public.race_engineer_costs where user_id = _me and tag > _tag - 30;
  end if;
  if _eigen >= coalesce(_l.usd, 0) then
    return jsonb_build_object('erlaubt', false, 'grund', 'monat');
  end if;
  if _plan = 'alliance' then
    select * into _lteam from public.race_engineer_limits where name = 'alliance_team';
    select coalesce(sum(c.usd - c.probe_usd), 0) into _team
      from public.race_engineer_costs c
     where c.tag > _tag - 30
       and c.user_id in (select m.user_id from public.team_members m
                          where m.team_id = (select t.team_id from public.team_members t where t.user_id = _me limit 1));
    if _team >= coalesce(_lteam.usd, 0) then
      return jsonb_build_object('erlaubt', false, 'grund', 'monat');
    end if;
  end if;
  -- Gemeinsame Tagesbeträge: einer für alle kostenlosen Konten, einer für alle Probezeiten. Beide wachsen mit den Abos;
  -- Zahlende sind nur durch ihren eigenen Rahmen begrenzt
  if _frei then
    select * into _topf from public.race_engineer_pot(_tag); -- zählt dabei einmal am Tag die Abos
    if _plan = 'probe' then
      select * into _topf from public.race_engineer_pot_probe(_tag);
    end if;
    select coalesce((select case when _plan = 'probe' then d.probe_usd else d.frei_usd end from public.race_engineer_daily d where d.tag = _tag), 0) into _heute;
    if _heute >= _topf.usd then
      return jsonb_build_object('erlaubt', false, 'grund', 'gesamt');
    end if;
  end if;

  -- Großes Modell nur für Auswertungen und nur im Rahmen – sonst antwortet das günstige Modell
  if _art in ('nachbesprechung', 'analyse', 'gedaechtnis') then
    _gross := _eigen < coalesce(_l.gross_usd, 0)
      and (_plan <> 'alliance' or _team < coalesce(_lteam.gross_usd, 0))
      and (not _frei or _heute < _topf.gross_usd)
      and coalesce((select gross from public.race_engineer_monthly where user_id = _me and monat = _monat), 0) < 150
      and (select count(*) from public.race_engineer_usage
            where user_id = _me and art in ('nachbesprechung', 'analyse', 'gedaechtnis')
              and created_at > now() - interval '1 day') < 25;
  end if;

  -- Vorsichtig vorab buchen; race_engineer_cost trägt nach, was die Antwort wirklich mehr gekostet hat
  _usd := case when _gross then 0.015 when _art = 'funk' then 0.0005 when _art = 'frage' then 0.001 else 0.002 end;
  insert into public.race_engineer_usage (user_id, art, usd) values (_me, _art, _usd);
  perform public.race_engineer_buchen(_me, _usd, _plan);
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

-- Echte Kosten einer Antwort nachtragen: wie in 071, dazu der Betrag der Probezeiten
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
    perform public.race_engineer_buchen(_me, _neu - _z.usd, public.race_engineer_plan(_me));
  end if;
end;
$$;
revoke execute on function public.race_engineer_cost(text, numeric) from public, anon;
grant execute on function public.race_engineer_cost(text, numeric) to authenticated;

-- ---------------------------------------------------------
-- 3) Kostenübersicht: Probezeiten mit Kosten und Erfolg
-- ---------------------------------------------------------
create or replace function public.kosten_uebersicht()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _tag date := (now() at time zone 'utc')::date;
begin
  if not public.is_site_admin() then raise exception 'Nur für Admins mit Zwei-Faktor-Anmeldung.'; end if;
  return jsonb_build_object(
    'konten',      (select count(*) from public.profiles),
    'aktiv',       (select count(*) from public.user_presence where last_seen_at > now() - interval '30 days'),
    'pole',        (select count(*) from public.user_plans where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days')),
    'alliance',    (select count(*) from public.teams where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days')),
    'personen',    (select count(*) from public.team_members m join public.teams t on t.id = m.team_id
                     where t.status in ('active', 'past_due') and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')),
    'proben',      (select count(*) from public.app_proben where ende > now()),
    'proben_ende', (select count(*) from public.app_proben where ende <= now()),
    'proben_neu',  (select count(*) from public.app_proben where beginn > now() - interval '30 days'),
    -- von den beendeten Probezeiten: Wer hat heute ein Abo (selbst oder im Team)?
    'proben_abo',  (select count(*) from public.app_proben p where p.ende <= now()
                     and (exists (select 1 from public.user_plans u where u.user_id = p.user_id and u.status in ('active', 'past_due'))
                       or exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id where m.user_id = p.user_id and t.status in ('active', 'past_due')))),
    'ki_frei_usd', (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag > _tag - 30),
    'ki_probe_usd', (select coalesce(sum(probe_usd), 0) from public.race_engineer_daily where tag > _tag - 30),
    'ki_usd',      (select coalesce(sum(usd), 0) from public.race_engineer_costs where tag > _tag - 30),
    'ki_heute',    (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag = _tag),
    'topf_heute',  (select l.usd + coalesce((select d.abos from public.race_engineer_daily d where d.tag = _tag), 0) * public.gsra_wert('ki_frei_je_abo', 0)
                      from public.race_engineer_limits l where l.name = 'paddock_tag'),
    'probe_heute', (select coalesce(sum(probe_usd), 0) from public.race_engineer_daily where tag = _tag),
    'probe_topf_heute', (select t.usd from public.race_engineer_pot_probe(_tag) t),
    'dateien',     (select coalesce(jsonb_object_agg(b.bucket_id, b.gb), '{}'::jsonb)
                      from (select o.bucket_id, round(sum(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::numeric else 0 end) / 1073741824, 4) as gb
                              from storage.objects o group by o.bucket_id) b),
    'datenbank_gb', round(pg_database_size(current_database()) / 1073741824.0, 4));
end;
$$;
revoke execute on function public.kosten_uebersicht() from public, anon;
grant execute on function public.kosten_uebersicht() to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Probezeit einmal je Person 077' as pruefung,
       case when to_regprocedure('public.app_probe_starten(text, text)') is not null
             and to_regprocedure('public.app_probe_starten()') is null
             and to_regprocedure('public.app_probe_iracing(text)') is not null
             and pg_get_functiondef('public.race_engineer_turn(text)'::regprocedure) like '%race_engineer_pot_probe%'
             and pg_get_functiondef('public.race_engineer_cost(text, numeric)'::regprocedure) like '%race_engineer_buchen%'
             and pg_get_functiondef('public.race_engineer_plan(uuid)'::regprocedure) like '%app_proben%'
             and (select count(*) from public.probe_salz) = 1
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Spuren und Zusatz für niemanden lesbar oder änderbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.probe_spuren', 'select')
             and not has_table_privilege('authenticated', 'public.probe_spuren', 'insert')
             and not has_table_privilege('authenticated', 'public.probe_spuren', 'delete')
             and not has_table_privilege('authenticated', 'public.probe_salz', 'select')
             and not has_table_privilege('authenticated', 'public.app_proben', 'insert')
             and not has_function_privilege('authenticated', 'public.probe_spur(text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.race_engineer_buchen(uuid, numeric, text)', 'execute')
             and not has_function_privilege('anon', 'public.app_probe_starten(text, text)', 'execute')
             and not has_function_privilege('anon', 'public.app_probe_iracing(text)', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Renningenieur je Probezeit ' || public.gsra_wert('ki_probe', 0)::float || ' $, alle zusammen höchstens '
       || (select t.usd::float from public.race_engineer_pot_probe((now() at time zone 'utc')::date) t) || ' $ heute', 'ja';
