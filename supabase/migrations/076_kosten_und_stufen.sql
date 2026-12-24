-- =========================================================
-- GSRA – 076: Kosten je kostenlosem Konto drastisch gesenkt, viel weniger Abfragen, Pole zum Ausprobieren (Wunsch 24.12.)
-- =========================================================
-- Fund beim Rechnen: Ein kostenloses Konto konnte bis zu 0,90 € im Monat kosten (KI und Dateien). Dazu kamen Abfragen,
-- die mit jedem Mitglied teurer werden: Der Messenger fragte je Chat vier- bis fünfmal einzeln nach, der rote Punkt
-- durchsuchte alle Nachrichten der letzten 30 Tage, und der Online-Status prüfte jede Minute jedes einzelne Konto.
--
--  1) KI: Ein kostenloses Konto hat 0,03 $ in 30 Tagen (die erste große Auswertung mit dem großen Modell, danach das
--     günstige, danach der eingebaute Renningenieur). Alle kostenlosen Konten zusammen haben einen Topf je Tag: 2 $ und
--     1 Cent je laufendem Abo. Er wächst also nur, wenn auch Geld hereinkommt.
--  2) Dateien im Messenger: kostenlos bis 10 MB je Datei, 30 MB am Tag, 60 MB in 30 Tagen (vorher 50 / 200 / 1.000 MB).
--     Dazu nach dem Vorbild von WhatsApp: Große Dateien (über 1 MB, also vor allem Videos) liegen nur begrenzt auf dem
--     Server – 30 Tage, mit Pole oder Alliance ein Jahr. Danach haben sie die Geräte, die sie geöffnet haben; das
--     Vorschaubild bleibt. Fotos, Sprachnachrichten und Texte sind klein und bleiben immer. Gilt nur für neue Dateien.
--     Was zu einer offenen Meldung oder zur Beweissicherung gehört, wird nicht gelöscht.
--  3) Messenger: eine Abfrage für alle Chats statt vieler einzelner; der rote Punkt sieht nur in den eigenen Chats nach.
--     Ein Lebenszeichen je Minute (gsra_puls) ersetzt drei Anfragen und die ständige Live-Verbindung jeder Seite.
--  4) Online-Status: nur noch die eigenen Freunde, direkt über den Index. Die Namen, die oben durch die Kopfzeile fahren,
--     werden alle 10 Minuten einmal für alle gemischt – vorher sah jeder Seitenaufruf bei jedem Mitglied das Abo nach.
--  5) Pole in der App einmal 14 Tage kostenlos testen. Endet von selbst, ohne Zahlungsdaten. Gilt nur für das, was auf dem
--     eigenen Gerät gerechnet wird – nicht für Pro Setups, Stint-Planer, Servicegebühr oder den größeren KI-Rahmen.
--  6) Übersicht für Admins: Nutzer, Abos, KI-Kosten und Speicher in echten Zahlen.
--
-- Alle Beträge lassen sich jederzeit ändern, zum Beispiel:
--   update public.race_engineer_limits set usd = 0.05 where name = 'paddock';
--   update public.chat_file_limits set monat_mb = 100, tage = 60 where name = 'paddock';
--   update public.gsra_werte set zahl = 0 where name = 'probe_tage';            -- 0 = keine Probezeit
--   update public.race_engineer_limits set usd = 0, gross_usd = 0 where name = 'paddock_tag';  -- Notbremse
-- Voraussetzung: 072 (073–075 dürfen, müssen aber nicht). Darf mehrfach laufen (geänderte Beträge bleiben stehen).
-- Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 0) Einzelne Werte an einer Stelle
-- ---------------------------------------------------------
create table if not exists public.gsra_werte (
  name  text primary key check (name ~ '^[a-z_]{3,40}$'),
  zahl  numeric(14, 4) not null check (zahl >= 0),
  notiz text
);
insert into public.gsra_werte (name, zahl, notiz) values
  ('probe_tage',     14,   'So viele Tage lässt sich Pole in der App einmal kostenlos testen (0 = aus)'),
  ('ki_frei_je_abo', 0.01, 'US-Dollar je Tag und laufendem Abo, um die der KI-Topf aller kostenlosen Konten wächst'),
  ('datei_behalten_mb', 1, 'Dateien im Messenger bis zu dieser Größe (MB) bleiben dauerhaft auf dem Server')
on conflict (name) do nothing;
alter table public.gsra_werte enable row level security;
revoke all on public.gsra_werte from public, anon, authenticated;

create or replace function public.gsra_wert(_name text, _sonst numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select w.zahl from public.gsra_werte w where w.name = _name), _sonst);
$$;
revoke execute on function public.gsra_wert(text, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 1) KI-Renningenieur für kostenlose Konten
-- ---------------------------------------------------------
-- nur, wenn noch die Beträge aus 071 gelten – selbst geänderte bleiben stehen
update public.race_engineer_limits set usd = 0.030, gross_usd = 0.010 where name = 'paddock' and usd = 0.50 and gross_usd = 0.25;
update public.race_engineer_limits set usd = 2.000, gross_usd = 1.000 where name = 'paddock_tag' and usd = 5.00 and gross_usd = 3.00;
alter table public.race_engineer_daily add column if not exists abos integer;

-- Topf aller kostenlosen Konten für einen Tag: fester Betrag und ein Anteil je laufendem Abo (ein Team zählt wie vier).
-- Die Abos werden einmal am Tag gezählt. Steht der feste Betrag auf 0, ist die KI für kostenlose Konten ganz aus.
create or replace function public.race_engineer_pot(_tag date, out usd numeric, out gross_usd numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  _l    public.race_engineer_limits%rowtype;
  _abos integer;
  _je   numeric := public.gsra_wert('ki_frei_je_abo', 0);
begin
  select * into _l from public.race_engineer_limits l where l.name = 'paddock_tag';
  if coalesce(_l.usd, 0) <= 0 then
    usd := 0; gross_usd := 0;
    return;
  end if;
  select d.abos into _abos from public.race_engineer_daily d where d.tag = _tag;
  if _abos is null then
    _abos := (select count(*) from public.user_plans p where p.status in ('active', 'past_due')
                and (p.current_period_end is null or p.current_period_end > now() - interval '3 days'))
           + 4 * (select count(*) from public.teams t where t.status in ('active', 'past_due')
                and (t.current_period_end is null or t.current_period_end > now() - interval '3 days'));
    insert into public.race_engineer_daily as d (tag, abos) values (_tag, _abos)
      on conflict (tag) do update set abos = excluded.abos;
  end if;
  usd := _l.usd + _abos * _je;
  gross_usd := least(_l.gross_usd + _abos * _je / 2, usd);
end;
$$;
revoke execute on function public.race_engineer_pot(date) from public, anon, authenticated;

-- Freigabe: wie in 071, nur der gemeinsame Rahmen der kostenlosen Konten kommt aus dem Topf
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
  -- Gemeinsamer Topf nur für kostenlose Konten (076): er wächst mit den Abos. Zahlende sind durch ihren eigenen Rahmen begrenzt
  if _frei then
    select * into _topf from public.race_engineer_pot(_tag);
    select coalesce((select frei_usd from public.race_engineer_daily where tag = _tag), 0) into _heute;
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
-- 2) Dateien im Messenger: auch die Größe je Datei hängt am Abo
-- ---------------------------------------------------------
alter table public.chat_file_limits add column if not exists datei_mb integer not null default 50;
alter table public.chat_file_limits drop constraint if exists chat_file_limits_datei_mb;
alter table public.chat_file_limits add constraint chat_file_limits_datei_mb check (datei_mb between 1 and 50);
-- So viele Tage bleiben große Dateien auf dem Server
alter table public.chat_file_limits add column if not exists tage integer not null default 365;
alter table public.chat_file_limits drop constraint if exists chat_file_limits_tage;
alter table public.chat_file_limits add constraint chat_file_limits_tage check (tage between 7 and 3650);
update public.chat_file_limits set tag_mb = 30, monat_mb = 60, datei_mb = 10, tage = 30 where name = 'paddock' and tag_mb = 200 and monat_mb = 1000;

-- Welche Grenze gilt für diese Person? Admins der Seite wie Pole
create or replace function public.chat_datei_plan(_user uuid)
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
revoke execute on function public.chat_datei_plan(uuid) from public, anon, authenticated;

-- Was gilt für mich? mb = größte Datei (damit Videos schon auf dem Gerät passend verkleinert werden), tage = so lange
-- bleiben große Dateien abrufbar, tage_abo = mit Pole oder Alliance
create or replace function public.chat_datei_regeln()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('mb', coalesce(l.datei_mb, 50), 'tage', coalesce(l.tage, 365),
                            'tage_abo', coalesce((select p.tage from public.chat_file_limits p where p.name = 'pole'), 365))
    from (select auth.uid() as id) ich
    left join public.chat_file_limits l on l.name = public.chat_datei_plan(ich.id)
   where ich.id is not null;
$$;
revoke execute on function public.chat_datei_regeln() from public, anon;
grant execute on function public.chat_datei_regeln() to authenticated;

-- Darf ich gerade noch Dateien senden? (wie 072, Admins der Seite wie Pole)
create or replace function public.chat_upload_block()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _plan  text;
  _l     public.chat_file_limits%rowtype;
  _team  uuid;
  _tag   numeric;
  _monat numeric;
begin
  if _me is null then return 'tag'; end if;
  _plan := public.chat_datei_plan(_me);
  select * into _l from public.chat_file_limits where name = _plan;
  if _l.name is null then return null; end if;
  _tag := public.chat_upload_bytes(_me, now() - interval '1 day');
  if _tag >= _l.tag_mb * 1048576.0 then return 'tag'; end if;
  _monat := public.chat_upload_bytes(_me, now() - interval '30 days');
  if _monat >= _l.monat_mb * 1048576.0 then return 'monat'; end if;
  if _plan = 'alliance' then
    select team_id into _team from public.team_members where user_id = _me;
    select * into _l from public.chat_file_limits where name = 'alliance_team';
    if _team is not null and _l.name is not null then
      select coalesce(sum(public.chat_upload_bytes(m.user_id, now() - interval '30 days')), 0) into _monat
        from public.team_members m where m.team_id = _team;
      if _monat >= _l.monat_mb * 1048576.0 then return 'monat'; end if;
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.chat_upload_block() from public, anon;
grant execute on function public.chat_upload_block() to authenticated;

-- Die Seite prüft die Größe vor dem Hochladen; hier zählt, was wirklich im Speicher liegt (kein Umgehen über die Schnittstelle)
create or replace function public.messages_datei_groesse()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _wo    text := concat_ws(',', new.image_url, new.audio_url);
  _l     public.chat_file_limits%rowtype;
  _klein numeric := public.gsra_wert('datei_behalten_mb', 1) * 1048576;
  _d     record;
begin
  if new.sender_id is null or position('/chat_attachments/' in _wo) = 0 then return new; end if;
  select l.* into _l from public.chat_file_limits l where l.name = public.chat_datei_plan(new.sender_id);
  if _l.name is null then return new; end if;
  for _d in
    select o.name, case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::numeric else 0 end as groesse
      from unnest(public.chat_attachment_paths(_wo)) p
      join storage.objects o on o.bucket_id = 'chat_attachments' and o.name = p
  loop
    if _d.groesse > _l.datei_mb * 1048576.0 then
      raise exception 'Diese Datei ist größer als % MB. Größere Dateien sendest du mit dem Pole-Abo.', _l.datei_mb;
    end if;
    -- Große Datei: Ablauf vormerken. Nur eigene Dateien aus diesem Chat – sonst könnte jemand fremde Dateien vormerken
    if _d.groesse > _klein and _d.name !~ '\.vorschau\.jpg$'
       and starts_with(_d.name, new.chat_id::text || '/' || new.sender_id::text || '/') then
      perform public.storage_cleanup_enqueue('chat_attachments', _d.name, 'Aufbewahrung', now() + make_interval(days => _l.tage));
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function public.messages_datei_groesse() from public, anon, authenticated;
drop trigger if exists messages_datei_groesse on public.messages;
create trigger messages_datei_groesse before insert or update of image_url, audio_url on public.messages
  for each row execute function public.messages_datei_groesse();

-- Vormerken (wie 048): Kommt ein neuer Grund dazu, gilt ab dann dieser (z. B. Nachricht gelöscht und Beweissicherung vorbei)
create or replace function public.storage_cleanup_enqueue(_bucket text, _path text, _reason text, _due timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _path is null or char_length(_path) < 3 or char_length(_path) > 300 or position('..' in _path) > 0 then return; end if;
  insert into public.storage_cleanup_queue (bucket, path, reason, due_at)
  values (_bucket, _path, left(_reason, 120), coalesce(_due, now()))
  on conflict (bucket, path) do update set done_at = null, reason = excluded.reason, due_at = least(storage_cleanup_queue.due_at, excluded.due_at);
end;
$$;
revoke execute on function public.storage_cleanup_enqueue(text, text, text, timestamptz) from public, anon, authenticated;

-- Wird ein Chat-Anhang noch gebraucht? Wie 048, sieht aber nur im Chat der Datei nach (<Chat>/<Person>/<Datei>).
-- Vorher las jede abgelaufene Datei einmal ALLE Nachrichten – bei Millionen Nachrichten steht damit die Datenbank.
create or replace function public.chat_attachment_in_use(_path text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _probe text := regexp_replace(_path, '\.vorschau\.jpg$', '');
  _chat  uuid;
begin
  if _path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then
    _chat := split_part(_path, '/', 1)::uuid;
    return exists (select 1 from public.messages m where m.chat_id = _chat
                     and strpos(coalesce(m.image_url, '') || ',' || coalesce(m.audio_url, '') || ',' || coalesce(m.file_path, ''), _probe) > 0)
        or exists (select 1 from public.message_history h where h.chat_id = _chat
                     and strpos(coalesce(h.image_url, '') || ',' || coalesce(h.audio_url, ''), _probe) > 0);
  end if;
  return exists (select 1 from public.messages m
                 where strpos(coalesce(m.image_url, '') || ',' || coalesce(m.audio_url, '') || ',' || coalesce(m.file_path, ''), _probe) > 0)
      or exists (select 1 from public.message_history h
                 where strpos(coalesce(h.image_url, '') || ',' || coalesce(h.audio_url, ''), _probe) > 0);
end;
$$;
revoke execute on function public.chat_attachment_in_use(text) from public, anon, authenticated;

-- Frist einer großen Datei vorbei: Darf sie weg? leer = ja, sonst das neue Datum
create or replace function public.chat_datei_halten(_path text)
returns timestamptz
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _chat uuid;
  _tage integer;
  _seit timestamptz;
begin
  if _path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then
    return null;
  end if;
  _chat := split_part(_path, '/', 1)::uuid;
  -- Offene Meldung in diesem Chat oder gesicherte Kopie einer gelöschten Nachricht: in einer Woche noch einmal nachsehen
  if exists (select 1 from public.reports r where r.status = 'offen' and r.window_chat_id = _chat)
     or exists (select 1 from public.message_history h where h.chat_id = _chat and strpos(concat_ws(',', h.image_url, h.audio_url), _path) > 0) then
    return now() + interval '7 days';
  end if;
  -- Wer inzwischen ein Abo hat, behält auch seine älteren Dateien länger
  select l.tage into _tage from public.chat_file_limits l where l.name = public.chat_datei_plan(split_part(_path, '/', 2)::uuid);
  select o.created_at into _seit from storage.objects o where o.bucket_id = 'chat_attachments' and o.name = _path;
  if _seit + make_interval(days => coalesce(_tage, 30)) > now() + interval '1 day' then
    return _seit + make_interval(days => _tage);
  end if;
  return null;
end;
$$;
revoke execute on function public.chat_datei_halten(text) from public, anon, authenticated;

-- Fällige Dateien für die Server-Funktion „speicher-aufraeumen“ (wie 048, bis 1.000 je Lauf). Die Funktion selbst bleibt gleich.
create or replace function public.storage_cleanup_take(_limit integer default 200)
returns table (id bigint, bucket text, path text)
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.message_history where changed_at < now() - interval '180 days';
  update public.storage_cleanup_queue q set due_at = x.neu
    from (select f.id as nr, public.chat_datei_halten(f.path) as neu
            from (select s.id, s.path from public.storage_cleanup_queue s
                   where s.done_at is null and s.due_at <= now() and s.attempts < 5 and s.reason = 'Aufbewahrung'
                   order by s.due_at limit 1000) f) x
   where q.id = x.nr and x.neu is not null;
  return query
  with faellig as (
    select q.id from public.storage_cleanup_queue q
    where q.done_at is null and q.due_at <= now() and q.attempts < 5
      and (q.reason is distinct from 'Aufbewahrung' or public.chat_datei_halten(q.path) is null)
    order by q.due_at
    limit case when coalesce(_limit, 200) < 200 then greatest(_limit, 1) else 1000 end
    for update skip locked
  )
  update public.storage_cleanup_queue q set attempts = q.attempts + 1
  from faellig f where q.id = f.id
  returning q.id, q.bucket, q.path;
end;
$$;
revoke execute on function public.storage_cleanup_take(integer) from public, anon, authenticated;
do $$ begin
  execute 'grant execute on function public.storage_cleanup_take(integer) to service_role';
exception when undefined_object then null;  -- im Nachbau ohne Rolle service_role
end $$;

-- ---------------------------------------------------------
-- 3) Messenger: eine Abfrage statt vieler
-- ---------------------------------------------------------
-- Nur diese wenigen Zeilen durchsuchen statt des ganzen Chats
create index if not exists messages_chat_reaktion_idx on public.messages (chat_id, last_reaction_at desc) where last_reaction_at is not null;
create index if not exists messages_chat_bearbeitet_idx on public.messages (chat_id, edited_at desc) where edited_at is not null;
create index if not exists friendships_friend_status_idx on public.friendships (friend_id, status);
create index if not exists chats_offizielles_forum_idx on public.chats (created_at) where title = 'GSRA Official / Community Forum' and user1_id = user2_id;

-- Das offizielle Forum (gibt es versehentlich mehrere, gilt immer das älteste)
create or replace function public.offizielles_forum_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id from public.chats c
   where c.title = 'GSRA Official / Community Forum' and c.user1_id = c.user2_id
   order by c.created_at limit 1;
$$;
revoke execute on function public.offizielles_forum_id() from public, anon;
grant execute on function public.offizielles_forum_id() to authenticated;

-- Meine Chats: Direktchats, eigene und beigetretene Gruppen, auf Wunsch das offizielle Forum
create or replace function public.eigene_chat_ids(_forum boolean default true)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id from public.chats c where c.user1_id = auth.uid()
  union
  select c.id from public.chats c where c.user2_id = auth.uid()
  union
  select m.chat_id from public.chat_members m where m.user_id = auth.uid()
  union
  select f.id from (select public.offizielles_forum_id() as id) f where _forum and auth.uid() is not null and f.id is not null;
$$;
revoke execute on function public.eigene_chat_ids(boolean) from public, anon;
grant execute on function public.eigene_chat_ids(boolean) to authenticated;

-- Alles für die Chatliste in einer Antwort. Läuft mit den Rechten der aufrufenden Person: Die Leseregeln der Chats und
-- Nachrichten (nur Mitglieder, keine Blockierten) gelten unverändert.
create or replace function public.chat_uebersicht()
returns table (chat jsonb, letzte jsonb, reaktionen jsonb, bearbeitet jsonb, fremd_am timestamptz, gelesen_am timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  select x.* from (
  select to_jsonb(c) as chat,
         (select jsonb_build_object('id', m.id, 'created_at', m.created_at, 'sender_id', m.sender_id, 'text', left(m.text, 300))
            from public.messages m where m.chat_id = c.id order by m.created_at desc limit 1) as letzte,
         (select jsonb_agg(jsonb_build_object('id', r.id, 'reactions', r.reactions, 'last_reaction_user', r.last_reaction_user,
                                              'last_reaction_emoji', r.last_reaction_emoji, 'last_reaction_at', r.last_reaction_at) order by r.last_reaction_at desc)
            from (select m.id, m.reactions, m.last_reaction_user, m.last_reaction_emoji, m.last_reaction_at from public.messages m
                   where m.chat_id = c.id and m.last_reaction_at is not null order by m.last_reaction_at desc limit 5) r),
         (select jsonb_agg(jsonb_build_object('id', b.id, 'sender_id', b.sender_id, 'text', left(b.text, 300), 'is_edited', b.is_edited,
                                              'edited_at', b.edited_at, 'edit_count', b.edit_count) order by b.edited_at desc)
            from (select m.id, m.sender_id, m.text, m.is_edited, m.edited_at, m.edit_count from public.messages m
                   where m.chat_id = c.id and m.edited_at is not null order by m.edited_at desc limit 5) b),
         (select m.created_at from public.messages m
           where m.chat_id = c.id and m.sender_id is distinct from auth.uid() order by m.created_at desc limit 1),
         (select g.last_read_at from public.chat_reads g where g.chat_id = c.id and g.user_id = auth.uid())
    from public.chats c
   where c.id in (select public.eigene_chat_ids())) x
   order by x.letzte ->> 'created_at' desc nulls last; -- bei sehr vielen Chats liefert die Schnittstelle nur die ersten 1.000
$$;
revoke execute on function public.chat_uebersicht() from public, anon;
grant execute on function public.chat_uebersicht() to authenticated;

-- Roter Punkt: wie 058, sieht aber nur in den eigenen Chats nach statt in allen Nachrichten der letzten 30 Tage
create or replace function public.messenger_hinweis()
returns boolean
language plpgsql
stable
security invoker
set search_path to 'public'
as $$
declare
  _ich uuid := auth.uid();
begin
  if _ich is null then
    return false;
  end if;
  return exists (select 1 from public.friendships f where f.friend_id = _ich and f.status = 'pending')
      or exists (select 1 from public.user_warnings w where w.user_id = _ich and w.acknowledged_at is null)
      or exists (
           select 1
             from public.eigene_chat_ids() as k(id)
             left join public.chat_reads r on r.chat_id = k.id and r.user_id = _ich
            where exists (select 1 from public.messages m
                           where m.chat_id = k.id
                             and m.sender_id is distinct from _ich
                             and m.created_at > greatest(now() - interval '30 days', coalesce(r.last_read_at, '-infinity'::timestamptz)))
               -- Willkommensnachricht im offiziellen Forum: gilt als neu, bis es einmal geöffnet wurde
               or (r.last_read_at is null and k.id = public.offizielles_forum_id())
         );
end;
$$;
revoke execute on function public.messenger_hinweis() from public, anon;
grant execute on function public.messenger_hinweis() to authenticated;

-- Zugestellt-Häkchen: wie 004, aber nur über die eigenen Chats statt über alle
create or replace function public.mark_chats_delivered()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.chat_reads (chat_id, user_id, last_delivered_at)
  select k.id, auth.uid(), now()
    from public.eigene_chat_ids(false) as k(id)
    left join public.chat_reads r on r.chat_id = k.id and r.user_id = auth.uid()
   where exists (select 1 from public.messages msg
                  where msg.chat_id = k.id and msg.sender_id <> auth.uid()
                    and msg.created_at > coalesce(r.last_delivered_at, '-infinity'::timestamptz))
  on conflict (chat_id, user_id) do update set last_delivered_at = excluded.last_delivered_at;
end;
$$;

-- Mehrere Chats auf einmal als gelesen melden: „Alle als gelesen markieren“ und Lesestände, die bisher nur im Browser lagen
create or replace function public.mark_chats_read(_chats uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.chat_reads (chat_id, user_id, last_delivered_at, last_read_at)
  select k.id, auth.uid(), now(), now()
    from public.eigene_chat_ids() as k(id)
   where auth.uid() is not null and k.id = any(_chats)
  on conflict (chat_id, user_id) do update set last_delivered_at = excluded.last_delivered_at, last_read_at = excluded.last_read_at;
$$;
revoke execute on function public.mark_chats_read(uuid[]) from public, anon;
grant execute on function public.mark_chats_read(uuid[]) to authenticated;

-- Die Chatliste liest die letzte Nachricht immer aus den Nachrichten selbst. Die Textkopie in chats.last_message schreibt die
-- Seite nicht mehr (eine Anfrage weniger je Nachricht). Damit der Text einer gelöschten oder abgelaufenen Nachricht nirgends
-- stehen bleibt, hält die Datenbank das Feld leer – auch wenn noch eine alte, offene Seite hineinschreibt.
create or replace function public.chats_ohne_textkopie()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.last_message := '';
  return new;
end;
$$;
revoke execute on function public.chats_ohne_textkopie() from public, anon, authenticated;
drop trigger if exists gsra_chats_ohne_textkopie on public.chats;
create trigger gsra_chats_ohne_textkopie before insert or update of last_message on public.chats
  for each row execute function public.chats_ohne_textkopie();
update public.chats set last_message = '' where coalesce(last_message, '') <> '';

-- Ein Lebenszeichen für alles: online melden (nur wenn wirklich jemand da ist), Zugestellt-Häkchen setzen (nur wenn es
-- Neues gibt) und zurückgeben, ob der Punkt leuchtet. freunde und chats sind nur Anzahlen: Ändern sie sich, fragt die
-- Seite nach („hat deine Anfrage angenommen“, neuer Chat). Läuft mit den Rechten der aufrufenden Person.
create or replace function public.gsra_puls(_aktiv boolean default true)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _neu boolean;
begin
  if _ich is null then return jsonb_build_object('ungelesen', false, 'freunde', 0, 'chats', 0); end if;
  if coalesce(_aktiv, false) then perform public.presence_ping(); end if;
  _neu := public.messenger_hinweis();
  if _neu then perform public.mark_chats_delivered(); end if;
  return jsonb_build_object(
    'ungelesen', _neu,
    'freunde', (select count(*) from public.friendships f where f.user_id = _ich and f.status = 'accepted'),
    'chats', (select count(*) from public.eigene_chat_ids()));
end;
$$;
revoke execute on function public.gsra_puls(boolean) from public, anon;
grant execute on function public.gsra_puls(boolean) to authenticated;

-- Live-Verbindungen: Gelöschte Zeilen melden sich bei JEDER offenen Verbindung, auch in fremden Chats (die Datenbank kann
-- dafür keine Rechte prüfen). Kein Teil von GSRA braucht das – abgelaufene Nachrichten blendet der Messenger selbst aus.
-- Dazu kommen neue Chats und Mitgliedschaften, damit der Messenger nur noch auf die eigenen Chats hören muss.
do $$
begin
  alter publication supabase_realtime set (publish = 'insert, update');
exception when undefined_object or insufficient_privilege then
  raise notice 'Live-Verbindungen: Einstellung nicht geändert (%).', sqlerrm;
end $$;
do $$
declare t text;
begin
  foreach t in array array['chats', 'chat_members'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object or insufficient_privilege then
      null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------
-- 4) Online-Status: nur meine Freunde (und ich)
-- ---------------------------------------------------------
create or replace function public.freunde_online()
returns setof public.user_presence
language sql
stable
security definer
set search_path = public
as $$
  select p.*
    from (select auth.uid() as id
          union
          select f.friend_id from public.friendships f where f.user_id = auth.uid() and f.status = 'accepted'
          union
          select f.user_id from public.friendships f where f.friend_id = auth.uid() and f.status = 'accepted') k
    join public.user_presence p on p.user_id = k.id;
$$;
revoke execute on function public.freunde_online() from public, anon;
grant execute on function public.freunde_online() to authenticated;

-- Namen in der Kopfzeile (Pole und Alliance, wie 024): alle 10 Minuten einmal für alle gemischt. Bisher sah jeder
-- Seitenaufruf bei jedem einzelnen Mitglied nach, welches Abo es hat.
create table if not exists public.header_namen (
  eins  boolean primary key default true check (eins),
  stand timestamptz not null default now(),
  namen jsonb not null default '[]'::jsonb
);
alter table public.header_namen enable row level security;
revoke all on public.header_namen from public, anon, authenticated;

create or replace function public.visibility_names()
returns table (username text, plan text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  _namen jsonb;
  _stand timestamptz;
begin
  select h.namen, h.stand into _namen, _stand from public.header_namen h where h.eins;
  -- Nur einer rechnet, alle anderen bekommen solange den vorigen Stand
  if (_stand is null or _stand < now() - interval '10 minutes') and pg_try_advisory_xact_lock(hashtextextended('gsra-header-namen', 0)) then
    select coalesce(jsonb_agg(jsonb_build_object('username', x.name, 'plan', x.abo)), '[]'::jsonb) into _namen
      from (select p.username as name, min(a.abo) as abo -- „alliance“ steht im Alphabet vor „pole“
              from (select m.user_id, 'alliance' as abo from public.team_members m join public.teams t on t.id = m.team_id
                     where t.status in ('active', 'trialing', 'past_due') and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')
                    union all
                    select u.user_id, 'pole' from public.user_plans u
                     where u.status in ('active', 'trialing', 'past_due') and (u.current_period_end is null or u.current_period_end > now() - interval '3 days')) a
              join public.profiles p on p.id = a.user_id
             where p.show_in_header and coalesce(trim(p.username), '') <> ''
               and not exists (select 1 from public.user_bans b
                                where b.user_id = p.id and b.lifted_at is null and (b.banned_until is null or b.banned_until > now()))
             group by p.id, p.username
             order by random()
             limit 300) x;
    insert into public.header_namen (eins, stand, namen) values (true, now(), _namen)
      on conflict (eins) do update set stand = excluded.stand, namen = excluded.namen;
  end if;
  return query select e.username, e.plan from jsonb_to_recordset(coalesce(_namen, '[]'::jsonb)) as e(username text, plan text) order by random();
end;
$$;
revoke execute on function public.visibility_names() from public, anon;
grant execute on function public.visibility_names() to authenticated;

-- Wer seinen Namen ausblendet oder ändert, verschwindet sofort – nicht erst nach 10 Minuten
create or replace function public.header_namen_verwerfen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.header_namen where namen @> jsonb_build_array(jsonb_build_object('username', old.username));
  return null;
end;
$$;
revoke execute on function public.header_namen_verwerfen() from public, anon, authenticated;
drop trigger if exists gsra_header_namen on public.profiles;
create trigger gsra_header_namen after update of show_in_header, username on public.profiles for each row
  when (old.show_in_header is distinct from new.show_in_header or old.username is distinct from new.username)
  execute function public.header_namen_verwerfen();

-- ---------------------------------------------------------
-- 5) Pole in der App einmal kostenlos testen
-- ---------------------------------------------------------
create table if not exists public.app_proben (
  user_id uuid primary key references auth.users(id) on delete cascade,
  beginn  timestamptz not null default now(),
  ende    timestamptz not null
);
alter table public.app_proben enable row level security;
revoke all on public.app_proben from public, anon, authenticated;

-- Was darf die App zeigen? plan = Abo, probe_bis = laufende Probezeit, probe_tage = noch startbar (0 = nicht mehr)
create or replace function public.app_zugang()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _plan text;
  _ende timestamptz;
begin
  if _me is null then return jsonb_build_object('plan', 'gast', 'admin', false, 'probe_bis', null, 'probe_tage', floor(public.gsra_wert('probe_tage', 0))::integer); end if;
  _plan := public.plan_of(_me);
  select p.ende into _ende from public.app_proben p where p.user_id = _me;
  return jsonb_build_object(
    'plan', _plan,
    'admin', exists (select 1 from public.profiles x where x.id = _me and x.role = 'admin'),
    'probe_bis', case when _ende > now() and _plan = 'paddock' then _ende end,
    'probe_tage', case when _ende is null and _plan = 'paddock' then floor(public.gsra_wert('probe_tage', 0))::integer else 0 end);
end;
$$;
revoke execute on function public.app_zugang() from public;
grant execute on function public.app_zugang() to anon, authenticated; -- Gäste erfahren nur, wie viele Tage die Probezeit hat

create or replace function public.app_probe_starten()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _tage integer := floor(public.gsra_wert('probe_tage', 0))::integer;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deine Zwei-Faktor-Anmeldung.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _tage < 1 then raise exception 'Zurzeit gibt es keine Probezeit.'; end if;
  if public.plan_of(_me) <> 'paddock' then raise exception 'Du hast schon ein Abo – alles ist freigeschaltet.'; end if;
  insert into public.app_proben (user_id, ende) values (_me, now() + make_interval(days => _tage)) on conflict (user_id) do nothing;
  if not found then raise exception 'Du hast die Probezeit schon genutzt.'; end if;
  return public.app_zugang();
end;
$$;
revoke execute on function public.app_probe_starten() from public, anon;
grant execute on function public.app_probe_starten() to authenticated;

-- ---------------------------------------------------------
-- 6) Kosten in echten Zahlen (nur Admins mit zweitem Faktor)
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
    'ki_frei_usd', (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag > _tag - 30),
    'ki_usd',      (select coalesce(sum(usd), 0) from public.race_engineer_costs where tag > _tag - 30),
    'ki_heute',    (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag = _tag),
    'topf_heute',  (select l.usd + coalesce((select d.abos from public.race_engineer_daily d where d.tag = _tag), 0) * public.gsra_wert('ki_frei_je_abo', 0)
                      from public.race_engineer_limits l where l.name = 'paddock_tag'),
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
select 'Kosten und Stufen 076' as pruefung,
       case when pg_get_functiondef('public.race_engineer_turn(text)'::regprocedure) like '%race_engineer_pot%'
             and pg_get_functiondef('public.messenger_hinweis()'::regprocedure) like '%eigene_chat_ids%'
             and to_regprocedure('public.chat_uebersicht()') is not null
             and to_regprocedure('public.freunde_online()') is not null
             and to_regprocedure('public.gsra_puls(boolean)') is not null
             and pg_get_functiondef('public.visibility_names()'::regprocedure) like '%header_namen%'
             and to_regprocedure('public.app_probe_starten()') is not null
             and exists (select 1 from pg_trigger where tgname = 'messages_datei_groesse')
             and pg_get_functiondef('public.storage_cleanup_take(integer)'::regprocedure) like '%chat_datei_halten%'
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Beträge und Probezeiten für niemanden direkt lesbar oder änderbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.gsra_werte', 'select')
             and not has_table_privilege('authenticated', 'public.gsra_werte', 'update')
             and not has_table_privilege('authenticated', 'public.app_proben', 'select')
             and not has_table_privilege('authenticated', 'public.app_proben', 'insert')
             and not has_table_privilege('authenticated', 'public.header_namen', 'select')
             and not has_function_privilege('anon', 'public.gsra_puls(boolean)', 'execute')
             and not has_function_privilege('authenticated', 'public.race_engineer_pot(date)', 'execute')
             and not has_function_privilege('authenticated', 'public.chat_datei_plan(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.chat_datei_halten(text)', 'execute')
             and not has_function_privilege('authenticated', 'public.storage_cleanup_take(integer)', 'execute')
             and not has_function_privilege('authenticated', 'public.storage_cleanup_enqueue(text, text, text, timestamptz)', 'execute')
             and not has_function_privilege('anon', 'public.chat_uebersicht()', 'execute')
             and not has_function_privilege('anon', 'public.mark_chats_read(uuid[])', 'execute')
             and not exists (select 1 from public.chats where coalesce(last_message, '') <> '')
             and not has_function_privilege('anon', 'public.freunde_online()', 'execute')
             and not has_function_privilege('anon', 'public.app_probe_starten()', 'execute')
             and not has_function_privilege('anon', 'public.kosten_uebersicht()', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Kostenloses Konto: KI ' || (select usd from public.race_engineer_limits where name = 'paddock') || ' $ in 30 Tagen, Dateien '
       || datei_mb || ' MB je Datei, ' || monat_mb || ' MB in 30 Tagen, große bleiben ' || tage || ' Tage; Probezeit ' || floor(public.gsra_wert('probe_tage', 0)) || ' Tage', 'ja'
  from public.chat_file_limits where name = 'paddock';
