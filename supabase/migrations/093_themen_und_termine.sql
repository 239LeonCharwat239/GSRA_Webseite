-- =========================================================
-- GSRA – 093: Themen, Termine und Standort im Messenger (Wünsche 01.01. und 02.01.)
-- =========================================================
--  * Themen: Zu jeder Nachricht in einer Gruppe kann es eine eigene Unterhaltung geben. Ihre Antworten stehen nicht im
--    Verlauf, sondern nur im Thema (messages.thema = Nummer der Ausgangsnachricht). An der Ausgangsnachricht steht, wie
--    viele Antworten es gibt (thema_stand). Ein Thema gehört immer zum Kanal seiner Ausgangsnachricht – wer den Kanal
--    nicht sehen darf, sieht auch das Thema nicht. Mitteilungen bekommt nur, wer mitschreibt oder erwähnt wird.
--  * Termine: Titel, Zeitpunkt, Dauer, Ort und Beschreibung; jeder sagt zu, vielleicht oder ab. Wer zusagt, wird 15 Minuten
--    vorher erinnert (vorhandene Erinnerungen aus 085/089, keine neue Abfrage). Ändern und absagen darf, wer ihn angelegt
--    hat. In Gruppen gilt dafür dasselbe Recht wie für Umfragen.
--    Ein Termin kann gleich sagen, was er ist: Sprachanruf, Videoanruf, Sprachraum, Treffen oder Fahren (art, raum). Dann
--    führt zur vereinbarten Zeit ein Knopf direkt hinein.
--  * Standort: einmal gesendet oder live für 15 Minuten, 1 oder 8 Stunden. „Ungefähr“ rundet auch die Datenbank auf etwa
--    einen Kilometer. Live wird immer nur der letzte Punkt gespeichert (standort_live), nie ein Weg; nach dem Ende, beim
--    Löschen der Nachricht und spätestens nach 5 Minuten Aufräumen ist er weg. Lesen nur über eine Funktion.
-- Voraussetzung: 091. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Spalten und Tabelle – die Nachrichten-Nummer hat denselben Typ wie in public.messages
-- ---------------------------------------------------------
do $$
declare _typ text;
begin
  select format_type(a.atttypid, a.atttypmod) into _typ from pg_attribute a where a.attrelid = 'public.messages'::regclass and a.attname = 'id';
  execute format('alter table public.messages add column if not exists thema %s references public.messages(id) on delete cascade', _typ);
  execute format($f$
    create table if not exists public.termin_zusagen (
      message_id %1$s not null references public.messages(id) on delete cascade,
      user_id    uuid not null references auth.users(id) on delete cascade,
      wahl       smallint not null check (wahl in (1, 2, 3)), -- 1 dabei, 2 vielleicht, 3 nicht dabei
      created_at timestamptz not null default now(),
      primary key (message_id, user_id)
    )$f$, _typ);
  execute format($f$
    create table if not exists public.standort_live (
      message_id %1$s primary key references public.messages(id) on delete cascade,
      user_id    uuid not null references auth.users(id) on delete cascade,
      breite     numeric not null check (abs(breite) <= 90),
      laenge     numeric not null check (abs(laenge) <= 180),
      genau      integer not null default 0 check (genau between 0 and 100000), -- Meter
      bis        timestamptz not null,
      am         timestamptz not null default now()
    )$f$, _typ);
end $$;
alter table public.messages add column if not exists thema_stand jsonb; -- { n, am, von } – setzt nur die Datenbank
alter table public.messages add column if not exists termin jsonb;      -- { titel, am, dauer, ort, text, abgesagt, art, raum }
alter table public.messages add column if not exists standort jsonb;    -- { breite, laenge, ungefaehr, name } oder { live, bis, ungefaehr }
alter table public.chats add column if not exists themen_seit timestamptz; -- seit wann es hier Themen gibt
create index if not exists messages_thema_idx on public.messages (thema, created_at) where thema is not null;
create index if not exists messages_themen_idx on public.messages (chat_id) where thema_stand is not null;
create index if not exists messages_termin_idx on public.messages (chat_id) where termin is not null;
create index if not exists termin_zusagen_person_idx on public.termin_zusagen (user_id);
alter table public.termin_zusagen enable row level security;
revoke all on public.termin_zusagen from public, anon, authenticated;
create index if not exists standort_live_bis_idx on public.standort_live (bis);
create index if not exists standort_live_person_idx on public.standort_live (user_id);
alter table public.standort_live enable row level security;
revoke all on public.standort_live from public, anon, authenticated;

-- ---------------------------------------------------------
-- 2) Themen
-- ---------------------------------------------------------
-- Gehört diese Nachricht in dieses Thema? Leer = ja, sonst der Grund
create or replace function public.thema_pruefen(_chat uuid, _channel uuid, _thema public.messages.id%type)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare _m public.messages%rowtype;
begin
  select * into _m from public.messages where id = _thema;
  if _m.id is null or _m.chat_id <> _chat or (auth.uid() is not null and not public.nachricht_sichtbar(_thema)) then return 'Dieses Thema gibt es nicht mehr.'; end if;
  if _m.thema is not null or _m.system_art is not null or _m.sender_id is null then return 'Zu dieser Nachricht kann es kein Thema geben.'; end if;
  if _m.channel_id is distinct from _channel then return 'Dieses Thema gehört zu einem anderen Kanal.'; end if;
  if not exists (select 1 from public.chats c where c.id = _chat and c.title is not null and c.user1_id = c.user2_id) then return 'Themen gibt es nur in Gruppen.'; end if;
  return null;
end;
$$;

create or replace function public.messages_thema_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare _grund text;
begin
  if tg_op = 'UPDATE' then
    if current_user = 'authenticated' and (new.thema is distinct from old.thema or new.thema_stand is distinct from old.thema_stand) then
      raise exception 'Das Thema einer Nachricht lässt sich nicht ändern.';
    end if;
    return new;
  end if;
  new.thema_stand := null;
  if new.thema is not null then
    _grund := public.thema_pruefen(new.chat_id, new.channel_id, new.thema);
    if _grund is not null then raise exception '%', _grund; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_thema_guard on public.messages;
create trigger gsra_messages_thema_guard before insert or update on public.messages for each row execute function public.messages_thema_guard();

-- Zahl der Antworten an der Ausgangsnachricht; die Änderung kommt über die vorhandene Live-Verbindung an
create or replace function public.messages_thema_stand()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _n integer; _am timestamptz; _von uuid;
begin
  if tg_op = 'INSERT' then
    update public.messages set thema_stand = jsonb_build_object('n', coalesce((thema_stand ->> 'n')::integer, 0) + 1, 'am', new.created_at, 'von', new.sender_id) where id = new.thema;
    update public.chats set themen_seit = now() where id = new.chat_id and themen_seit is null;
    return null;
  end if;
  -- Endgültig gelöscht (z. B. selbstlöschend): neu zählen. Ist die Ausgangsnachricht selbst weg, trifft das niemanden.
  select count(*) over (), m.created_at, m.sender_id into _n, _am, _von from public.messages m where m.thema = old.thema order by m.created_at desc limit 1;
  update public.messages set thema_stand = case when coalesce(_n, 0) > 0 then jsonb_build_object('n', _n, 'am', _am, 'von', _von) end where id = old.thema;
  return null;
end;
$$;
drop trigger if exists gsra_messages_thema_neu on public.messages;
create trigger gsra_messages_thema_neu after insert on public.messages for each row when (new.thema is not null) execute function public.messages_thema_stand();
drop trigger if exists gsra_messages_thema_weg on public.messages;
create trigger gsra_messages_thema_weg after delete on public.messages for each row when (old.thema is not null) execute function public.messages_thema_stand();

create or replace function public.chats_themen_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then new.themen_seit := case when tg_op = 'UPDATE' then old.themen_seit end; end if;
  return new;
end;
$$;
drop trigger if exists gsra_chats_themen_guard on public.chats;
create trigger gsra_chats_themen_guard before insert or update on public.chats for each row execute function public.chats_themen_guard();

-- Alle Themen einer Gruppe, zuletzt benutzte zuerst. Läuft mit den Rechten der Person: Verborgenes bleibt verborgen
create or replace function public.themen_liste(_chat uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', left(x.text, 200), 'von', x.sender_id, 'kanal', x.channel_id, 'stand', x.thema_stand) order by x.am desc), '[]'::jsonb)
    from (select m.id, m.text, m.sender_id, m.channel_id, m.thema_stand, (m.thema_stand ->> 'am')::timestamptz as am
            from public.messages m where m.chat_id = _chat and m.thema_stand is not null and (m.expires_at is null or m.expires_at > now())
           order by 6 desc limit 50) x;
$$;

-- Mitteilungen (089): In einem Thema nur, wer dort mitschreibt oder erwähnt wird
create or replace function public.push_ziele(_m public.messages)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _c public.chats%rowtype;
  _n integer;
begin
  select * into _c from public.chats where id = _m.chat_id;
  if _c.title is null or _c.user1_id is distinct from _c.user2_id then
    return query select case when _c.user1_id = _m.sender_id then _c.user2_id else _c.user1_id end;
    return;
  end if;
  select count(*) into _n from (select 1 from public.chat_members m where m.chat_id = _m.chat_id limit 201) x;
  return query
    select x.user_id from (select m.user_id from public.chat_members m where m.chat_id = _m.chat_id and (_n <= 200 or m.user_id = any (coalesce(_m.erwaehnt, '{}')))
                           union select _c.user1_id where _n <= 200) x
     where x.user_id <> _m.sender_id
       -- bis 50 Mitglieder jede Nachricht (außer in öffentlichen Gruppen), sonst nur Erwähnungen; „@alle“ bis 200 Mitglieder
       and (x.user_id = any (coalesce(_m.erwaehnt, '{}')) or _m.alle_erwaehnt
            or (_n <= 50 and not coalesce(_c.is_public, false)
                and (_m.thema is null or exists (select 1 from public.messages t where (t.id = _m.thema or t.thema = _m.thema) and t.sender_id = x.user_id))))
       and (_m.channel_id is null or public.channel_stufe(_m.channel_id, x.user_id) >= 1);
end;
$$;

-- ---------------------------------------------------------
-- 3) Termine
-- ---------------------------------------------------------
create or replace function public.termin_pruefen(_t jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  _titel text := btrim(coalesce(_t ->> 'titel', ''));
  _ort   text := nullif(btrim(coalesce(_t ->> 'ort', '')), '');
  _text  text := nullif(btrim(coalesce(_t ->> 'text', '')), '');
  _art   text := nullif(_t ->> 'art', '');
  _raum  text := nullif(_t ->> 'raum', '');
  _am    timestamptz;
  _dauer integer;
begin
  if jsonb_typeof(_t) is distinct from 'object' then raise exception 'Dieser Termin ist unvollständig.'; end if;
  if _art not in ('sprache', 'video', 'raum', 'treffen', 'strecke') then raise exception 'Diese Art von Termin gibt es nicht.'; end if;
  if (_art is not distinct from 'raum') <> (_raum is not null) or _raum !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'Bitte wähle einen Sprachraum.'; end if;
  if char_length(_titel) not between 1 and 100 or _titel ~ '[[:cntrl:]]' then raise exception 'Der Titel darf 1 bis 100 Zeichen haben.'; end if;
  if char_length(_ort) > 120 or _ort ~ '[[:cntrl:]]' then raise exception 'Der Ort darf höchstens 120 Zeichen haben.'; end if;
  if char_length(_text) > 500 then raise exception 'Die Beschreibung darf höchstens 500 Zeichen haben.'; end if;
  begin
    _am := (_t ->> 'am')::timestamptz;
    _dauer := (_t ->> 'dauer')::integer;
  exception when others then
    raise exception 'Zeitpunkt oder Dauer sind ungültig.';
  end;
  if _am is null or _am < now() or _am > now() + interval '1 year' then raise exception 'Bitte wähle einen Zeitpunkt in den nächsten 12 Monaten.'; end if;
  if _dauer not between 5 and 2880 then raise exception 'Ein Termin dauert höchstens zwei Tage.'; end if;
  return jsonb_build_object('titel', _titel, 'am', _am, 'dauer', _dauer, 'ort', _ort, 'text', _text, 'abgesagt', false, 'art', _art, 'raum', _raum);
end;
$$;

create or replace function public.termin_ende(_t jsonb)
returns timestamptz
language sql
stable
set search_path = public
as $$ select (_t ->> 'am')::timestamptz + make_interval(mins => coalesce((_t ->> 'dauer')::integer, 120)); $$;

-- Der Sprachraum muss zu dieser Gruppe gehören
create or replace function public.termin_raum_ok(_chat uuid, _t jsonb)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _t ->> 'raum' is null or exists (select 1 from public.group_channels c where c.id::text = _t ->> 'raum' and c.chat_id = _chat and c.art = 'sprache');
$$;

create or replace function public.messages_termin_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.termin is null then return new; end if;
    if new.umfrage is not null or new.liste is not null or (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null
       or (to_jsonb(new) ->> 'file_path') is not null or coalesce(jsonb_typeof(to_jsonb(new) -> 'sticker'), 'null') <> 'null' then
      raise exception 'Ein Termin kann keine Dateien enthalten.';
    end if;
    if current_user = 'authenticated' and not public.group_darf(new.chat_id, 'umfragen') then raise exception 'In dieser Gruppe darfst du keine Termine anlegen.'; end if;
    new.termin := public.termin_pruefen(new.termin);
    if not public.termin_raum_ok(new.chat_id, new.termin) then raise exception 'Diesen Sprachraum gibt es hier nicht.'; end if;
    new.text := '📅 ' || (new.termin ->> 'titel'); -- für Vorschau, Suche, Meldungen und ältere App-Stände
    -- Gesperrte Wörter und Links gelten auch für Ort und Beschreibung
    if current_user = 'authenticated' then perform public.group_inhalt_check(new.chat_id, concat_ws(' ', new.termin ->> 'titel', new.termin ->> 'ort', new.termin ->> 'text')); end if;
    return new;
  end if;
  if current_user = 'authenticated' and new.termin is distinct from old.termin then raise exception 'Ein Termin lässt sich nur über „Ändern“ anpassen.'; end if;
  if new.text is distinct from old.text and old.termin is not null then
    if new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.termin := null;
    elsif current_user = 'authenticated' then
      raise exception 'Ein Termin lässt sich nicht als Text bearbeiten.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_termin_guard on public.messages;
create trigger gsra_messages_termin_guard before insert or update on public.messages for each row execute function public.messages_termin_guard();

-- Die eigene Erinnerung „15 Minuten vorher“ erkennt man an genau diesem Zeitpunkt; selbst gewählte bleiben unberührt
create or replace function public.termin_erinnerung_weg(_message public.messages.id%type, _am timestamptz, _user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.message_marks k where k.message_id = _message and k.erinnern_am = _am - interval '15 minutes' and k.gemerkt is null and (_user is null or k.user_id = _user);
  update public.message_marks k set erinnern_am = null where k.message_id = _message and k.erinnern_am = _am - interval '15 minutes' and (_user is null or k.user_id = _user);
end;
$$;

-- Termin gelöscht: Zusagen und Erinnerungen gehen mit
create or replace function public.messages_termin_weg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.termin_zusagen where message_id = new.id;
  perform public.termin_erinnerung_weg(new.id, (old.termin ->> 'am')::timestamptz, null);
  return null;
end;
$$;
drop trigger if exists gsra_messages_termin_weg on public.messages;
create trigger gsra_messages_termin_weg after update on public.messages for each row when (old.termin is not null and new.termin is null) execute function public.messages_termin_weg();

-- Stand mehrerer Termine auf einmal; nur, was man auch sehen darf
create or replace function public.termin_stand(_messages text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then '{}'::jsonb else coalesce((
    select jsonb_object_agg(m.id::text, jsonb_build_object(
             'zahlen', (select jsonb_build_array(count(*) filter (where z.wahl = 1), count(*) filter (where z.wahl = 2), count(*) filter (where z.wahl = 3)) from public.termin_zusagen z where z.message_id = m.id),
             'meine', (select z.wahl from public.termin_zusagen z where z.message_id = m.id and z.user_id = auth.uid())))
      from public.messages m where m.id::text = any (_messages[1:20]) and m.termin is not null and public.nachricht_sichtbar(m.id)), '{}'::jsonb) end;
$$;

create or replace function public.termin_wer(_message public.messages.id%type)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.nachricht_sichtbar(_message) and not public.is_banned() then coalesce((
    select jsonb_agg(jsonb_build_object('id', x.user_id, 'name', x.username, 'wahl', x.wahl) order by x.created_at)
      from (select z.user_id, p.username, z.wahl, z.created_at from public.termin_zusagen z left join public.profiles p on p.id = z.user_id
             where z.message_id = _message order by z.created_at limit 500) x), '[]'::jsonb) end;
$$;

-- _wahl: 1 dabei, 2 vielleicht, 3 nicht dabei, leer = zurücknehmen
create or replace function public.termin_zusage(_message public.messages.id%type, _wahl integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _t   jsonb;
  _am  timestamptz;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  select m.termin into _t from public.messages m where m.id = _message for share;
  if _t is null then raise exception 'Diesen Termin gibt es nicht mehr.'; end if;
  if _t -> 'abgesagt' = 'true'::jsonb then raise exception 'Dieser Termin wurde abgesagt.'; end if;
  if public.termin_ende(_t) < now() then raise exception 'Dieser Termin ist schon vorbei.'; end if;
  if _wahl is not null and _wahl not in (1, 2, 3) then raise exception 'Bitte wähle eine der drei Antworten.'; end if;
  _am := (_t ->> 'am')::timestamptz;
  if _wahl is null then
    delete from public.termin_zusagen where message_id = _message and user_id = _ich;
  else
    insert into public.termin_zusagen (message_id, user_id, wahl) values (_message, _ich, _wahl)
    on conflict (message_id, user_id) do update set wahl = excluded.wahl, created_at = now();
  end if;
  if _wahl in (1, 2) then
    perform pg_advisory_xact_lock(hashtextextended('gsra-merken:' || _ich::text, 0));
    if _am - interval '15 minutes' > now() and (select count(*) from public.message_marks where user_id = _ich and erinnern_am is not null) < 50 then
      insert into public.message_marks (user_id, message_id, erinnern_am) values (_ich, _message, _am - interval '15 minutes')
      on conflict (user_id, message_id) do update set erinnern_am = coalesce(message_marks.erinnern_am, excluded.erinnern_am);
    end if;
  else
    perform public.termin_erinnerung_weg(_message, _am, _ich);
  end if;
  return public.termin_stand(array[_message::text]);
end;
$$;

-- Ändern (_termin) oder absagen (_termin leer): nur, wer ihn angelegt hat
create or replace function public.termin_aendern(_message public.messages.id%type, _termin jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich  uuid := auth.uid();
  _m    public.messages%rowtype;
  _neu  jsonb;
  _alt  timestamptz;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _m from public.messages where id = _message and sender_id = _ich for update;
  if _m.termin is null or not public.nachricht_sichtbar(_message) then raise exception 'Nur wer den Termin angelegt hat, kann ihn ändern.'; end if;
  if _m.termin -> 'abgesagt' = 'true'::jsonb then raise exception 'Dieser Termin wurde abgesagt.'; end if;
  if public.termin_ende(_m.termin) < now() then raise exception 'Dieser Termin ist schon vorbei.'; end if;
  _alt := (_m.termin ->> 'am')::timestamptz;
  if _termin is null then
    _neu := _m.termin || jsonb_build_object('abgesagt', true);
    perform public.termin_erinnerung_weg(_message, _alt, null);
  else
    perform public.channel_post_check(_m.chat_id, _m.channel_id, false, false);
    _neu := public.termin_pruefen(_termin);
    if not public.termin_raum_ok(_m.chat_id, _neu) then raise exception 'Diesen Sprachraum gibt es hier nicht.'; end if;
    perform public.group_inhalt_check(_m.chat_id, concat_ws(' ', _neu ->> 'titel', _neu ->> 'ort', _neu ->> 'text'));
    update public.message_marks k set erinnern_am = greatest((_neu ->> 'am')::timestamptz - interval '15 minutes', now() + interval '1 minute')
     where k.message_id = _message and k.erinnern_am = _alt - interval '15 minutes' and (_neu ->> 'am')::timestamptz <> _alt;
  end if;
  update public.messages set termin = _neu, text = '📅 ' || (_neu ->> 'titel') where id = _message;
  return _neu;
end;
$$;

-- Was steht an? Alle kommenden Termine aus den eigenen Chats
create or replace function public.termine_kommend()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then '[]'::jsonb else coalesce((
    select jsonb_agg(public.nachricht_kurz(x.id) || jsonb_build_object('termin', x.termin, 'meine', (select z.wahl from public.termin_zusagen z where z.message_id = x.id and z.user_id = auth.uid())) order by x.am)
      from (select m.id, m.termin, (m.termin ->> 'am')::timestamptz as am from public.messages m
             where m.chat_id in (select public.eigene_chat_ids()) and m.termin is not null and m.termin -> 'abgesagt' = 'false'::jsonb
               and public.termin_ende(m.termin) > now() and public.nachricht_sichtbar(m.id)
             order by 3 limit 50) x), '[]'::jsonb) end;
$$;

-- ---------------------------------------------------------
-- 4) Standort
-- ---------------------------------------------------------
create or replace function public.standort_pruefen(_s jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  _name text := nullif(btrim(coalesce(_s ->> 'name', '')), '');
  _grob boolean := coalesce(_s -> 'ungefaehr' = 'true'::jsonb, false);
  _b numeric; _l numeric;
begin
  -- Live: in der Nachricht steht nur, wie lange; der Punkt selbst liegt in standort_live
  if jsonb_typeof(_s) = 'object' and _s ? 'live' then
    if _s -> 'live' not in ('15'::jsonb, '60'::jsonb, '480'::jsonb) then raise exception 'Live teilen geht für 15 Minuten, 1 Stunde oder 8 Stunden.'; end if;
    return jsonb_build_object('live', _s -> 'live', 'ungefaehr', _grob);
  end if;
  if jsonb_typeof(_s) is distinct from 'object' or jsonb_typeof(_s -> 'breite') is distinct from 'number' or jsonb_typeof(_s -> 'laenge') is distinct from 'number' then
    raise exception 'Dieser Standort ist unvollständig.';
  end if;
  _b := (_s ->> 'breite')::numeric; _l := (_s ->> 'laenge')::numeric;
  if abs(_b) > 90 or abs(_l) > 180 then raise exception 'Diesen Standort gibt es nicht.'; end if;
  if char_length(_name) > 120 or _name ~ '[[:cntrl:]]' then raise exception 'Der Name darf höchstens 120 Zeichen haben.'; end if;
  return jsonb_build_object('breite', round(_b, case when _grob then 2 else 5 end), 'laenge', round(_l, case when _grob then 2 else 5 end), 'ungefaehr', _grob, 'name', _name);
end;
$$;

create or replace function public.messages_standort_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.standort is null then return new; end if;
    if new.umfrage is not null or new.liste is not null or new.termin is not null or (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null
       or (to_jsonb(new) ->> 'file_path') is not null or coalesce(jsonb_typeof(to_jsonb(new) -> 'sticker'), 'null') <> 'null' then
      raise exception 'Ein Standort kann keine Dateien enthalten.';
    end if;
    new.standort := public.standort_pruefen(new.standort);
    if new.standort ? 'live' then new.standort := new.standort || jsonb_build_object('bis', now() + make_interval(mins => (new.standort ->> 'live')::integer)); end if;
    new.text := '📍 ' || case when new.standort ? 'live' then 'Live-Standort' else coalesce(new.standort ->> 'name', 'Standort') end;
    if current_user = 'authenticated' then perform public.group_inhalt_check(new.chat_id, new.text); end if;
    return new;
  end if;
  if current_user = 'authenticated' and new.standort is distinct from old.standort then raise exception 'Ein gesendeter Standort lässt sich nicht ändern.'; end if;
  if new.text is distinct from old.text and old.standort is not null then
    if new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.standort := null;
    elsif current_user = 'authenticated' then
      raise exception 'Ein gesendeter Standort lässt sich nicht ändern.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_standort_guard on public.messages;
create trigger gsra_messages_standort_guard before insert or update on public.messages for each row execute function public.messages_standort_guard();

create or replace function public.messages_standort_weg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.standort_live where message_id = new.id;
  return null;
end;
$$;
drop trigger if exists gsra_messages_standort_weg on public.messages;
create trigger gsra_messages_standort_weg after update on public.messages for each row when (old.standort is not null and new.standort is null) execute function public.messages_standort_weg();

-- Neuer Punkt des eigenen Live-Standorts. false = läuft nicht mehr (beendet, abgelaufen, gelöscht, Chat verlassen)
create or replace function public.standort_live_setzen(_message public.messages.id%type, _breite numeric, _laenge numeric, _genau integer default 0)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _s   jsonb;
  _n   integer;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _breite is null or _laenge is null or abs(_breite) > 90 or abs(_laenge) > 180 then raise exception 'Diesen Standort gibt es nicht.'; end if;
  select m.standort into _s from public.messages m where m.id = _message and m.sender_id = _ich for update;
  if _s is null or not _s ? 'live' or (_s ->> 'bis')::timestamptz <= now() or not public.nachricht_sichtbar(_message) then return false; end if;
  if (select count(*) from public.standort_live l where l.user_id = _ich and l.bis > now() and l.message_id <> _message) >= 5 then raise exception 'Du teilst deinen Live-Standort schon in fünf Chats.'; end if;
  _n := case when _s -> 'ungefaehr' = 'true'::jsonb then 2 else 5 end;
  insert into public.standort_live as l (message_id, user_id, breite, laenge, genau, bis)
  values (_message, _ich, round(_breite, _n), round(_laenge, _n), least(greatest(coalesce(_genau, 0), 0), 100000), (_s ->> 'bis')::timestamptz)
  on conflict (message_id) do update set breite = excluded.breite, laenge = excluded.laenge, genau = excluded.genau, am = now()
   where l.am < now() - interval '4 seconds'; -- öfter bringt nichts und kostet nur
  return true;
end;
$$;

create or replace function public.standort_live_beenden(_message public.messages.id%type)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare _s jsonb;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  select m.standort into _s from public.messages m where m.id = _message and m.sender_id = auth.uid() for update;
  if _s is null or not _s ? 'live' then raise exception 'Diesen Live-Standort gibt es nicht mehr.'; end if;
  delete from public.standort_live where message_id = _message;
  if (_s ->> 'bis')::timestamptz > now() then
    _s := _s || jsonb_build_object('bis', now());
    update public.messages set standort = _s where id = _message;
  end if;
  return _s;
end;
$$;

create or replace function public.standort_live_stand(_messages text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then '{}'::jsonb else coalesce((
    select jsonb_object_agg(l.message_id::text, jsonb_build_object('breite', l.breite, 'laenge', l.laenge, 'genau', l.genau, 'am', l.am))
      from public.standort_live l where l.message_id::text = any (_messages[1:20]) and l.bis > now() and public.nachricht_sichtbar(l.message_id)), '{}'::jsonb) end;
$$;

create or replace function public.standort_live_aufraeumen()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare _n integer;
begin
  delete from public.standort_live where bis <= now();
  get diagnostics _n = row_count;
  return _n;
end;
$$;
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-standort-aufraeumen') then perform cron.unschedule('gsra-standort-aufraeumen'); end if;
  perform cron.schedule('gsra-standort-aufraeumen', '*/5 * * * *', 'select public.standort_live_aufraeumen()');
end $$;

-- ---------------------------------------------------------
-- 5) Rechte der Funktionen: Gäste nichts, interne auch für Angemeldete nicht
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'thema_pruefen', 'messages_thema_guard', 'messages_thema_stand', 'chats_themen_guard', 'themen_liste', 'push_ziele', 'termin_pruefen', 'termin_ende', 'messages_termin_guard',
      'termin_erinnerung_weg', 'messages_termin_weg', 'termin_stand', 'termin_wer', 'termin_zusage', 'termin_aendern', 'termine_kommend', 'standort_pruefen', 'messages_standort_guard',
      'termin_raum_ok', 'messages_standort_weg', 'standort_live_setzen', 'standort_live_beenden', 'standort_live_stand', 'standort_live_aufraeumen']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('thema_pruefen', 'themen_liste', 'termin_pruefen', 'termin_stand', 'termin_wer', 'termin_zusage', 'termin_aendern', 'termine_kommend', 'standort_pruefen', 'termin_raum_ok', 'standort_live_setzen', 'standort_live_beenden', 'standort_live_stand') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Messenger: Themen, Termine und Standort 093' as pruefung,
       case when (select count(*) from pg_trigger where tgname in ('gsra_messages_thema_guard', 'gsra_messages_thema_neu', 'gsra_messages_thema_weg', 'gsra_messages_termin_guard', 'gsra_messages_termin_weg', 'gsra_chats_themen_guard', 'gsra_messages_standort_guard', 'gsra_messages_standort_weg')) = 8
             and pg_get_functiondef('public.push_ziele(public.messages)'::regprocedure) like '%_m.thema%'
             and to_regprocedure('public.themen_liste(uuid)') is not null and to_regprocedure('public.termine_kommend()') is not null
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Zusagen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.termin_zusagen', 'select')
             and not has_table_privilege('authenticated', 'public.standort_live', 'select')
             and not has_function_privilege('anon', 'public.standort_live_stand(text[])', 'execute')
             and not has_function_privilege('anon', 'public.termine_kommend()', 'execute')
             and not has_function_privilege('anon', 'public.themen_liste(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.push_ziele(public.messages)', 'execute')
            then 'ja' else 'NEIN' end;
