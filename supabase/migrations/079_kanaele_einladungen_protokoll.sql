-- =========================================================
-- GSRA – 079: Kanäle mit eigenen Rechten, angepinnte Nachrichten, Einladungslinks mit Ablauf, Protokoll für
-- Moderatoren, Erwähnungen, Umfragen, Weiterleiten und Chats stummschalten (Wunsch 29.12.)
-- =========================================================
--  * Kanäle: Eine Gruppe oder ein Forum kann zusätzlich zum Hauptkanal „Allgemein“ bis zu 30 Kanäle haben. Für jeden
--    Kanal legt man je Rolle (oder für alle) fest: kein Zugang, nur lesen, schreiben, moderieren.
--    Hauptkanal = Nachricht ohne channel_id. So bleiben alle bisherigen Nachrichten und Chats unverändert.
--  * Drei neue Rechte für Rollen: kanaele (Kanäle verwalten), anpinnen, alle (@alle erwähnen).
--  * Anpinnen: höchstens 50 Nachrichten je Kanal. Im Einzelchat dürfen es beide.
--  * Einladungslinks: laufen nach einer Stunde bis 30 Tagen ab, auf Wunsch nach einer Zahl von Beitritten.
--  * Protokoll: wer hat was geändert, 90 Tage lang, nur für Mitglieder mit einem Verwaltungsrecht. Texte gelöschter
--    Nachrichten stehen nie darin.
--  * Erwähnungen: Die Datenbank lässt nur Mitglieder durch, die den Kanal auch sehen.
--  * Umfragen: Stimmen ändert jeder nur für sich, nach dem Ende niemand mehr.
--  * Chat stummschalten: kein roter Punkt mehr, außer man wird selbst erwähnt.
-- Wer einen Kanal nicht sehen darf, bekommt auch über die Schnittstelle, die Suche, Meldungen und Dateien nichts daraus.
-- Voraussetzung: 078. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – geschrieben wird nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.group_channels (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 32 and name !~ '[[:cntrl:]]'),
  thema      text check (thema is null or (char_length(thema) between 1 and 200 and thema !~ '[[:cntrl:]]')),
  art        text not null default 'text' check (art in ('text', 'sprache')),
  position   integer not null default 1,
  langsam    integer check (langsam in (0, 5, 10, 30, 60, 300, 900, 3600)), -- leer = wie die Gruppe
  created_at timestamptz not null default now()
);
create unique index if not exists group_channels_name_idx on public.group_channels (chat_id, lower(name));

-- role_id leer = alle Mitglieder. stufe: 0 kein Zugang, 1 nur lesen, 2 schreiben, 3 moderieren
create table if not exists public.group_channel_rights (
  channel_id uuid not null references public.group_channels(id) on delete cascade,
  role_id    uuid references public.group_roles(id) on delete cascade,
  stufe      smallint not null check (stufe between 0 and 3)
);
create unique index if not exists group_channel_rights_rolle_idx on public.group_channel_rights (channel_id, role_id) where role_id is not null;
create unique index if not exists group_channel_rights_alle_idx on public.group_channel_rights (channel_id) where role_id is null;
create index if not exists group_channel_rights_role_idx on public.group_channel_rights (role_id);

alter table public.messages add column if not exists channel_id uuid references public.group_channels(id) on delete cascade;
alter table public.messages add column if not exists weitergeleitet boolean not null default false;
alter table public.messages add column if not exists erwaehnt uuid[];
alter table public.messages add column if not exists alle_erwaehnt boolean not null default false;
alter table public.messages add column if not exists umfrage jsonb;
alter table public.messages add column if not exists system_art text; -- setzt nur die Datenbank selbst
create index if not exists messages_kanal_idx on public.messages (channel_id, created_at desc) where channel_id is not null;
create index if not exists messages_erwaehnt_idx on public.messages (chat_id, created_at desc) where erwaehnt is not null or alle_erwaehnt;
alter table public.message_history add column if not exists channel_id uuid;

-- Ändert sich etwas an den Kanälen, bekommt die Gruppe einen neuen Stand – offene Fenster laden dann nach
alter table public.chats add column if not exists kanal_stand timestamptz;

-- Hauptkanal: channel_id = chat_id
create table if not exists public.channel_reads (
  user_id      uuid not null references auth.users(id) on delete cascade,
  channel_id   uuid not null,
  chat_id      uuid not null references public.chats(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, channel_id)
);
create index if not exists channel_reads_chat_idx on public.channel_reads (chat_id);

create table if not exists public.chat_mutes (
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id uuid not null references public.chats(id) on delete cascade,
  bis     timestamptz not null,
  primary key (user_id, chat_id)
);

-- Die Nachrichten-Nummer hat denselben Typ wie in public.messages (Muster aus 003/004)
do $$
declare _typ text;
begin
  select format_type(a.atttypid, a.atttypmod) into _typ from pg_attribute a where a.attrelid = 'public.messages'::regclass and a.attname = 'id';
  execute format($f$
    create table if not exists public.message_pins (
      message_id %1$s primary key references public.messages(id) on delete cascade,
      chat_id    uuid not null references public.chats(id) on delete cascade,
      channel_id uuid references public.group_channels(id) on delete cascade,
      pinned_by  uuid references auth.users(id) on delete set null,
      created_at timestamptz not null default now()
    )$f$, _typ);
  execute format($f$
    create table if not exists public.poll_votes (
      message_id %1$s not null references public.messages(id) on delete cascade,
      user_id    uuid not null references auth.users(id) on delete cascade,
      wahl       smallint[] not null check (cardinality(wahl) between 1 and 10),
      created_at timestamptz not null default now(),
      primary key (message_id, user_id)
    )$f$, _typ);
end $$;
create index if not exists message_pins_chat_idx on public.message_pins (chat_id, channel_id, created_at desc);

create table if not exists public.group_invites (
  code       text primary key check (code ~ '^[A-Za-z0-9]{12}$'),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_uses   integer not null default 0 check (max_uses in (0, 1, 5, 10, 25, 50, 100)), -- 0 = beliebig viele
  uses       integer not null default 0,
  revoked_at timestamptz
);
create index if not exists group_invites_chat_idx on public.group_invites (chat_id, created_at desc);
create index if not exists group_invites_person_idx on public.group_invites (created_by, created_at desc);

create table if not exists public.group_log (
  id         bigint generated always as identity primary key,
  chat_id    uuid not null references public.chats(id) on delete cascade,
  actor      uuid references auth.users(id) on delete set null,
  art        text not null,
  ziel       uuid references auth.users(id) on delete set null,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists group_log_chat_idx on public.group_log (chat_id, id desc);

do $$
declare t text;
begin
  foreach t in array array['group_channels', 'group_channel_rights', 'channel_reads', 'chat_mutes', 'message_pins', 'poll_votes', 'group_invites', 'group_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- Rollen kennen jetzt elf Rechte
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.group_roles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%schreiben%' loop
    execute format('alter table public.group_roles drop constraint %I', c);
  end loop;
  alter table public.group_roles add constraint group_roles_rechte_check
    check (rechte <@ array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen', 'kanaele', 'anpinnen', 'alle']::text[]);
end $$;

-- ---------------------------------------------------------
-- 2) Wer darf was in einem Kanal? (intern; kanal_lesen fragt nur nach sich selbst)
-- ---------------------------------------------------------
-- Gründer und Gruppenadmins: 3. Sonst zählt die höchste Stufe der eigenen Rollen, dann „alle Mitglieder“,
-- dann das, was in der ganzen Gruppe gilt.
create or replace function public.channel_stufe(_channel uuid, _user uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
        when k.rang < 0 then 0
        when k.rang >= 100000 then 3
        else coalesce(
          (select max(cr.stufe)::integer from public.group_channel_rights cr
             join public.group_member_roles mr on mr.role_id = cr.role_id
            where cr.channel_id = _channel and mr.chat_id = k.chat_id and mr.user_id = _user),
          (select cr.stufe::integer from public.group_channel_rights cr where cr.channel_id = _channel and cr.role_id is null),
          case when 'schreiben' = any (coalesce((select s.mitglied_rechte from public.group_settings s where s.chat_id = k.chat_id), array['schreiben', 'dateien']))
                 or exists (select 1 from public.group_member_roles mr join public.group_roles g on g.id = mr.role_id
                             where mr.chat_id = k.chat_id and mr.user_id = _user and 'schreiben' = any (g.rechte)) then 2 else 1 end)
      end
      from (select c.chat_id, public.group_rank_of(c.chat_id, _user) as rang from public.group_channels c where c.id = _channel) k), 0);
$$;

create or replace function public.kanal_lesen(_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.channel_stufe(_channel, auth.uid()) >= 1;
$$;

create or replace function public.can_post_in_channel(_chat uuid, _channel uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when _channel is null then public.can_post_in_chat(_chat)
              else exists (select 1 from public.group_channels c where c.id = _channel and c.chat_id = _chat and c.art = 'text')
                   and public.channel_stufe(_channel, auth.uid()) >= 2
                   and (public.group_rank_of(_chat, auth.uid()) >= 100000
                        or not exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = auth.uid() and m.stumm_bis > now()))
         end;
$$;

-- Darf ich diese Nachricht sehen? (für Anpinnen und Umfragen)
create or replace function public.nachricht_sichtbar(_message public.messages.id%type)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.messages m
     where m.id = _message and public.is_chat_participant(m.chat_id) and not public.i_blocked(m.sender_id)
       and (m.channel_id is null or public.kanal_lesen(m.channel_id)) and (m.expires_at is null or m.expires_at > now()));
$$;

revoke execute on function public.channel_stufe(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 3) Nachrichten: lesen und schreiben nur mit Zugang zum Kanal
-- ---------------------------------------------------------
drop policy if exists "GSRA: Kanäle nur mit Zugang" on public.messages;
create policy "GSRA: Kanäle nur mit Zugang" on public.messages
  as restrictive for all to authenticated
  using (channel_id is null or public.kanal_lesen(channel_id))
  with check (channel_id is null or public.kanal_lesen(channel_id));

drop policy if exists "Schreiben nur als Teilnehmer" on public.messages;
create policy "Schreiben nur als Teilnehmer" on public.messages
  as restrictive for insert to authenticated
  with check (public.can_post_in_channel(chat_id, channel_id));

-- Meldungen für Menschen, bevor die Zugriffsregel nur „nicht erlaubt“ sagt (wie group_post_check aus 073, dazu Kanäle)
create or replace function public.channel_post_check(_chat uuid, _channel uuid, _datei boolean, _neu boolean)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me     uuid := auth.uid();
  _rang   integer;
  _stufe  integer := 0;
  _k      public.group_channels%rowtype;
  _s      public.group_settings%rowtype;
  _m      public.chat_members%rowtype;
  _pause  integer;
  _warten integer;
begin
  if _me is null then return; end if;
  if _channel is not null then
    select * into _k from public.group_channels where id = _channel and chat_id = _chat;
    _stufe := public.channel_stufe(_channel, _me);
    if _neu and (_k.id is null or _stufe = 0) then raise exception 'Diesen Kanal gibt es nicht mehr.'; end if;
    if _neu and _k.art <> 'text' then raise exception 'In diesem Kanal kann man nur sprechen.'; end if;
  end if;
  _rang := public.group_rank_of(_chat, _me);
  if _rang < 0 or _rang >= 100000 then return; end if; -- kein Gruppenchat bzw. Gruppenadmin
  select * into _m from public.chat_members where chat_id = _chat and user_id = _me;
  if _m.stumm_bis > now() then
    raise exception 'Du bist in dieser Gruppe bis % Uhr stummgeschaltet.', to_char(_m.stumm_bis at time zone 'Europe/Berlin', 'DD.MM., HH24:MI');
  end if;
  if not _neu then return; end if;
  if _channel is not null and _stufe < 2 then raise exception 'In diesem Kanal darfst du nur lesen.'; end if;
  if _datei and not public.group_right_of(_chat, _me, 'dateien') then raise exception 'In dieser Gruppe darfst du keine Dateien senden.'; end if;
  select * into _s from public.group_settings where chat_id = _chat;
  if _s.regeln is not null and (_m.regeln_ok is null or _m.regeln_ok < _s.regeln_stand) then
    raise exception 'In dieser Gruppe gelten Regeln. Bitte bestätige sie zuerst.';
  end if;
  _pause := coalesce(_k.langsam, _s.langsam, 0);
  if _pause > 0 and _stufe < 3 and not public.group_right_of(_chat, _me, 'loeschen') then
    -- Eigener Langsam-Modus des Kanals: nur Nachrichten in diesem Kanal zählen
    select ceil(_pause - extract(epoch from now() - max(created_at)))::integer into _warten
      from public.messages
     where sender_id = _me and chat_id = _chat and created_at > now() - make_interval(secs => _pause)
       and (_k.langsam is null or channel_id = _channel);
    if _warten > 0 then
      raise exception 'Langsam-Modus: Du kannst in % wieder schreiben.', case when _warten >= 60 then ceil(_warten / 60.0) || ' Minuten' else _warten || ' Sekunden' end;
    end if;
  end if;
end;
$$;

create or replace function public.messages_group_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then return new; end if; -- Hinweise der Funktionen („… hat die Gruppe verlassen.“)
  if tg_op = 'INSERT' then
    perform public.channel_post_check(new.chat_id, new.channel_id, (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null
                                                                   or (to_jsonb(new) ->> 'file_path') is not null, true);
  elsif old.sender_id = auth.uid() and new.text is distinct from old.text
        and new.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht') then
    perform public.channel_post_check(new.chat_id, new.channel_id, false, false); -- Stummgeschaltete ändern auch alte Beiträge nicht mehr
  end if;
  return new;
end;
$$;

-- Umfrage prüfen und auf die erlaubten Felder bringen: 2 bis 10 verschiedene Antworten, Ende spätestens in 30 Tagen
create or replace function public.umfrage_pruefen(_u jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  _frage text := btrim(coalesce(_u ->> 'frage', ''));
  _aus   jsonb;
  _bis   timestamptz;
begin
  if jsonb_typeof(_u) is distinct from 'object' or jsonb_typeof(_u -> 'optionen') is distinct from 'array' then raise exception 'Diese Umfrage ist unvollständig.'; end if;
  if char_length(_frage) not between 1 and 200 or _frage ~ '[[:cntrl:]]' then raise exception 'Die Frage darf 1 bis 200 Zeichen haben.'; end if;
  if exists (select 1 from jsonb_array_elements(_u -> 'optionen') o where jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 80 or (o #>> '{}') ~ '[[:cntrl:]]') then
    raise exception 'Jede Antwort darf 1 bis 80 Zeichen haben.';
  end if;
  select jsonb_agg(btrim(o #>> '{}') order by n) into _aus from jsonb_array_elements(_u -> 'optionen') with ordinality x(o, n);
  if coalesce(jsonb_array_length(_aus), 0) not between 2 and 10 then raise exception 'Eine Umfrage braucht 2 bis 10 Antworten.'; end if;
  if (select count(distinct lower(o)) from jsonb_array_elements_text(_aus) o) <> jsonb_array_length(_aus) then raise exception 'Jede Antwort darf nur einmal vorkommen.'; end if;
  if _u ->> 'bis' is not null then
    begin
      _bis := (_u ->> 'bis')::timestamptz;
    exception when others then
      raise exception 'Das Ende der Umfrage ist ungültig.';
    end;
    if _bis < now() + interval '1 minute' or _bis > now() + interval '31 days' then raise exception 'Eine Umfrage läuft höchstens 30 Tage.'; end if;
  end if;
  return jsonb_build_object('frage', _frage, 'optionen', _aus, 'mehrfach', coalesce(_u -> 'mehrfach' = 'true'::jsonb, false), 'bis', _bis);
end;
$$;

-- Nur Mitglieder, die den Kanal auch sehen; höchstens 20. Fragt jemand von außerhalb, kommt nichts zurück.
create or replace function public.erwaehnungen_pruefen(_chat uuid, _channel uuid, _ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is not null and public.is_chat_participant(_chat) then
    (select array_agg(x.id) from (
       select distinct u.id from unnest(_ids[1:50]) u(id)
         join public.chat_members m on m.chat_id = _chat and m.user_id = u.id
        where u.id <> auth.uid() and (_channel is null or public.channel_stufe(_channel, u.id) >= 1)
        limit 20) x) end;
$$;

create or replace function public.messages_zusatz_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare _pfad text;
begin
  if tg_op = 'UPDATE' then
    if current_user = 'authenticated' and (new.channel_id is distinct from old.channel_id or new.umfrage is distinct from old.umfrage
         or new.erwaehnt is distinct from old.erwaehnt or new.alle_erwaehnt is distinct from old.alle_erwaehnt
         or new.weitergeleitet is distinct from old.weitergeleitet or new.system_art is distinct from old.system_art) then
      raise exception 'Kanal, Umfrage und Erwähnungen einer Nachricht lassen sich nicht ändern.';
    end if;
    if new.text is distinct from old.text and new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                                           'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.umfrage := null;
      new.erwaehnt := null;
      new.alle_erwaehnt := false;
    end if;
    return new;
  end if;

  if current_user = 'authenticated' then new.system_art := null; end if;
  if new.umfrage is not null then
    if (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null or (to_jsonb(new) ->> 'file_path') is not null then
      raise exception 'Eine Umfrage kann keine Dateien enthalten.';
    end if;
    new.umfrage := public.umfrage_pruefen(new.umfrage);
    new.text := '📊 ' || (new.umfrage ->> 'frage'); -- für Vorschau, Suche und Meldungen
  end if;
  if new.erwaehnt is not null then new.erwaehnt := public.erwaehnungen_pruefen(new.chat_id, new.channel_id, new.erwaehnt); end if;
  if new.alle_erwaehnt and current_user = 'authenticated' and not public.group_right(new.chat_id, 'alle') then
    raise exception 'In dieser Gruppe darfst du nicht alle auf einmal erwähnen.';
  end if;
  -- Dateien eines Kanals tragen seine Nummer im Namen – daran erkennt der Speicher, wer sie öffnen darf
  if new.channel_id is not null then
    for _pfad in select substring(btrim(u) from '/chat_attachments/([^?#,]+)') from regexp_split_to_table(concat_ws(',', to_jsonb(new) ->> 'image_url', to_jsonb(new) ->> 'audio_url'), ',') u
                 union all select to_jsonb(new) ->> 'file_path' loop
      if _pfad is not null and starts_with(_pfad, new.chat_id::text || '/')
         and not starts_with(split_part(_pfad, '/', 3), 'k_' || new.channel_id::text || '_') then
        raise exception 'Ungültiger Anhang.';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_zusatz_guard on public.messages;
create trigger gsra_messages_zusatz_guard before insert or update on public.messages for each row execute function public.messages_zusatz_guard();

-- Fremde Nachrichten für alle löschen: Recht „loeschen“ in der Gruppe oder Moderation in diesem Kanal
create or replace function public.kanal_can_delete(_channel uuid, _chat uuid, _sender uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.channel_stufe(_channel, auth.uid()) >= 3
     and exists (select 1 from public.group_channels c where c.id = _channel and c.chat_id = _chat)
     and public.group_rank_of(_chat, auth.uid()) >= public.group_rank_of(_chat, _sender);
$$;

create or replace function public.messages_guard_changes()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.chat_id is distinct from old.chat_id
     or new.sender_id is distinct from old.sender_id
     or (to_jsonb(new) -> 'created_at') is distinct from (to_jsonb(old) -> 'created_at') then
    raise exception 'Chat, Absender und Zeitpunkt einer Nachricht können nicht geändert werden.';
  end if;

  if old.sender_id = auth.uid() then
    return new;
  end if;

  -- Gruppenadmins und Rollen mit dem Recht löschen fremde Nachrichten ihrer Gruppe für alle (nur löschen, nicht umschreiben)
  if new.text = 'Diese Nachricht wurde von einem Gruppenadmin gelöscht'
     and new.image_url is null
     and (to_jsonb(new) ->> 'audio_url') is null
     and (public.group_can_delete(new.chat_id, old.sender_id)
          or (old.channel_id is not null and public.kanal_can_delete(old.channel_id, new.chat_id, old.sender_id))) then
    return new;
  end if;

  if exists (
       select 1
       from unnest(array['text', 'image_url', 'is_edited', 'edit_count', 'edited_at',
                         'audio_url', 'voice_duration', 'voice_waveform', 'transcript']) as spalte
       where (to_jsonb(new) -> spalte) is distinct from (to_jsonb(old) -> spalte)
     )
     or (new.reply_to is distinct from old.reply_to and new.reply_to is not null) then
    raise exception 'Fremde Nachrichten kannst du nicht bearbeiten, nur mit einer Reaktion versehen.';
  end if;

  if (coalesce(to_jsonb(new) -> 'reactions', '{}'::jsonb) - auth.uid()::text)
       is distinct from (coalesce(to_jsonb(old) -> 'reactions', '{}'::jsonb) - auth.uid()::text)
     or ((to_jsonb(new) ->> 'last_reaction_user') is distinct from (to_jsonb(old) ->> 'last_reaction_user')
         and (to_jsonb(new) ->> 'last_reaction_user') is not null
         and (to_jsonb(new) ->> 'last_reaction_user') <> auth.uid()::text) then
    raise exception 'Du kannst nur deine eigene Reaktion ändern.';
  end if;

  return new;
end;
$$;

create or replace function public.messages_guard_delete()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null or old.sender_id = auth.uid() then
    return old;
  end if;

  if exists (select 1 from public.chats c
             where c.id = old.chat_id and (c.user1_id = auth.uid() or c.user2_id = auth.uid()))
     -- Wird gerade der ganze Chat gelöscht, ist er hier schon weg – darüber hat bereits die Chat-Regel entschieden
     or not exists (select 1 from public.chats c where c.id = old.chat_id)
     -- ebenso, wenn gerade der ganze Kanal gelöscht wird
     or (old.channel_id is not null and not exists (select 1 from public.group_channels k where k.id = old.channel_id)) then
    return old;
  end if;

  raise exception 'Fremde Nachrichten kannst du nicht löschen.';
end;
$$;

create or replace function public.messages_keep_history()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.message_history (message_id, chat_id, sender_id, text, image_url, audio_url, transcript,
                                        change_type, changed_by, original_created_at, channel_id)
    values (old.id, old.chat_id, old.sender_id, old.text, old.image_url, old.audio_url, old.transcript,
            case when coalesce(current_setting('gsra.ablauf', true), '') = '1' then 'abgelaufen (selbstlöschend)' else 'endgültig gelöscht' end,
            auth.uid(), old.created_at, old.channel_id);
  elsif new.text is distinct from old.text or new.image_url is distinct from old.image_url
        or new.audio_url is distinct from old.audio_url then
    insert into public.message_history (message_id, chat_id, sender_id, text, image_url, audio_url, transcript,
                                        change_type, changed_by, original_created_at, channel_id)
    values (old.id, old.chat_id, old.sender_id, old.text, old.image_url, old.audio_url, old.transcript,
            case when new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                   'Diese Nachricht wurde von einem Gruppenadmin gelöscht')
                 then 'gelöscht' else 'bearbeitet' end,
            auth.uid(), old.created_at, old.channel_id);
  else
    return null;
  end if;
  delete from public.message_history where changed_at < now() - interval '180 days';
  return null;
end;
$$;

-- ---------------------------------------------------------
-- 4) Dateien: Anhänge eines Kanals öffnet nur, wer den Kanal sieht
-- ---------------------------------------------------------
create or replace function public.kanal_aus_dateiname(_name text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select substring(split_part(coalesce(_name, ''), '/', 3) from '^k_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_')::uuid;
$$;

create or replace function public.chat_attachment_allowed(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _first text := split_part(coalesce(_name, ''), '/', 1);
begin
  if auth.uid() is null or coalesce(_name, '') = '' or public.is_banned() then return false; end if;
  if public.is_site_admin() or public.is_moderator() then return true; end if;
  -- Neuer Speicherort: <Chat-ID>/<Nutzer-ID>/<Datei>
  if position('/' in _name) > 0 then
    if _first !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
    return public.is_chat_participant(_first::uuid)
       and (public.kanal_aus_dateiname(_name) is null or public.kanal_lesen(public.kanal_aus_dateiname(_name)));
  end if;
  -- Ältere Anhänge ohne Ordner: nur, wenn sie in einer Nachricht eines eigenen Chats stecken
  return exists (
    select 1 from public.messages m
    where (strpos(coalesce(m.image_url, ''), '/chat_attachments/' || _name) > 0
           or strpos(coalesce(m.audio_url, ''), '/chat_attachments/' || _name) > 0)
      and public.is_chat_participant(m.chat_id));
end;
$$;

create or replace function public.chat_attachment_upload_allowed(_name text)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _parts text[] := string_to_array(coalesce(_name, ''), '/');
  _chat  uuid;
begin
  if auth.uid() is null or public.is_banned() then return false; end if;
  if coalesce(array_length(_parts, 1), 0) <> 3 or _parts[2] <> auth.uid()::text or coalesce(_parts[3], '') = '' then return false; end if;
  if _parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  _chat := _parts[1]::uuid;
  return public.can_post_in_channel(_chat, public.kanal_aus_dateiname(_name))
     and (public.group_rank_of(_chat, auth.uid()) < 0 or public.group_right(_chat, 'dateien'))
     and public.chat_upload_block() is null;
end;
$$;

create or replace function public.chat_attachment_paths(_urls text)
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce(array_agg(distinct p), '{}') from (
    select substring(btrim(u) from '/chat_attachments/([^?#,]+)') as p
    from unnest(string_to_array(coalesce(_urls, ''), ',')) u
    union all
    select regexp_replace(substring(btrim(u) from '/chat_attachments/([^?#,]+)'),
                          'chatv_([0-9]+_[a-z0-9]+)(_[0-9]+s)?\.[a-z0-9]+$', 'chatv_\1.vorschau.jpg')
    from unnest(string_to_array(coalesce(_urls, ''), ',')) u
    where u ~ '/(k_[0-9a-f-]{36}_)?chatv_[0-9]+_[a-z0-9]+(_[0-9]+s)?\.[a-z0-9]+'
  ) x where p is not null and p <> '';
$$;

-- ---------------------------------------------------------
-- 5) Meldungen: Wer meldet, wählt nur aus Nachrichten, die er selbst sehen kann
-- ---------------------------------------------------------
create or replace function public.reportable_messages(_chat_id uuid, _user uuid)
returns table (id text, text text, image_url text, audio_url text, transcript text, created_at timestamptz, deleted boolean)
language sql
stable security definer
set search_path to 'public'
as $$
  select m.id::text, m.text, m.image_url, m.audio_url, m.transcript, m.created_at,
         m.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                    'Diese Nachricht wurde von einem Gruppenadmin gelöscht')
  from public.messages m
  where auth.uid() is not null and m.chat_id = _chat_id and m.sender_id = _user and public.is_chat_participant(_chat_id)
    and (m.channel_id is null or public.kanal_lesen(m.channel_id))
  order by m.created_at desc
  limit 30;
$$;

create or replace function public.submit_report(_reported uuid, _reason text, _details text default null,
                                                 _chat_id uuid default null, _message_ids text[] default null,
                                                 _whole_chat boolean default false,
                                                 _window_from timestamptz default null, _window_to timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _me       uuid := auth.uid();
  _selected text[];
  _whole    boolean := coalesce(_whole_chat, false);
  _scope    text := 'profil';
  _from     timestamptz;
  _to       timestamptz;
  _context  jsonb := '[]'::jsonb;
  _report   uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if _reported is null or _reported = _me then raise exception 'Du kannst dich nicht selbst melden.'; end if;
  if not exists (select 1 from public.profiles where id = _reported) then raise exception 'Nutzer nicht gefunden.'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'Bitte wähle einen Grund.'; end if;
  if (select count(*) from public.reports where reporter_id = _me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Du hast in kurzer Zeit sehr viele Meldungen gesendet. Bitte versuche es später erneut.';
  end if;

  if _chat_id is not null and public.is_chat_participant(_chat_id) and _window_from is not null then
    -- Zeitraum: nur prüfen und merken – das GSRA-Team lädt die Nachrichten bei der Prüfung direkt
    _from := _window_from;
    _to := coalesce(_window_to, now());
    if _from >= _to then raise exception 'Der Zeitraum ist ungültig – „von“ muss vor „bis“ liegen.'; end if;
    if _to > now() + interval '5 minutes' then raise exception 'Der Zeitraum darf nicht in der Zukunft liegen.'; end if;
    if _to - _from > interval '7 days' then raise exception 'Ein Zeitraum darf höchstens 7 Tage umfassen.'; end if;
    if _from < now() - interval '180 days' then raise exception 'Gemeldet werden können nur Zeiträume der letzten 180 Tage.'; end if;
    _scope := 'zeitraum';
    _whole := false;
  elsif _chat_id is not null and public.is_chat_participant(_chat_id) then
    -- Gemeldete Nachrichten: nur Nachrichten der gemeldeten Person aus diesem Chat (höchstens 30)
    select (array_agg(m.id::text order by m.created_at))[1:30] into _selected
    from public.messages m
    where m.chat_id = _chat_id and m.sender_id = _reported and m.id::text = any(coalesce(_message_ids, '{}'))
      and (m.channel_id is null or public.kanal_lesen(m.channel_id));
    if _selected is null then _whole := true; end if;
    _scope := case when _whole then 'chat' else 'auswahl' end;

    with sel as (
      select s.created_at, s.channel_id,
             greatest(s.created_at - interval '2 hours',
                      (select b.created_at from public.messages b
                        where b.chat_id = _chat_id and b.channel_id is not distinct from s.channel_id and b.created_at < s.created_at
                        order by b.created_at desc offset 19 limit 1)) as from_at,
             least(s.created_at + interval '2 hours',
                   (select a.created_at from public.messages a
                     where a.chat_id = _chat_id and a.channel_id is not distinct from s.channel_id and a.created_at > s.created_at
                     order by a.created_at offset 19 limit 1)) as to_at
      from public.messages s
      where s.chat_id = _chat_id and s.id::text = any(coalesce(_selected, '{}'))
    ), latest as (
      select l.id, l.created_at from public.messages l
      where _whole and l.chat_id = _chat_id and (l.channel_id is null or public.kanal_lesen(l.channel_id))
      order by l.created_at desc
      limit 150
    ), win as (
      select m.* from public.messages m
      where m.chat_id = _chat_id
        and (exists (select 1 from sel where m.created_at between sel.from_at and sel.to_at and m.channel_id is not distinct from sel.channel_id)
             or m.id in (select latest.id from latest))
    ), gone as (
      select h.*
      from public.message_history h
      where h.chat_id = _chat_id and h.change_type = 'endgültig gelöscht' and (h.channel_id is null or public.kanal_lesen(h.channel_id))
        and (exists (select 1 from sel where h.original_created_at between sel.from_at and sel.to_at and h.channel_id is not distinct from sel.channel_id)
             or (_whole and h.original_created_at >= coalesce((select min(latest.created_at) from latest), now())))
        and not exists (select 1 from public.messages x where x.id = h.message_id)
    )
    select coalesce(jsonb_agg(item order by sort_at, item ->> 'id'), '[]'::jsonb), min(sort_at), max(sort_at)
    into _context, _from, _to
    from (
      select w.created_at as sort_at, jsonb_build_object(
               'id', w.id::text,
               'sender_id', w.sender_id,
               'sender_name', coalesce(p.username, 'Fahrer'),
               'text', w.text,
               'image_url', w.image_url,
               'audio_url', w.audio_url,
               'transcript', w.transcript,
               'created_at', w.created_at,
               'reported', w.id::text = any(coalesce(_selected, '{}')),
               'deleted', w.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                     'Diese Nachricht wurde von einem Gruppenadmin gelöscht'),
               'history', (select jsonb_agg(jsonb_build_object('text', h.text, 'image_url', h.image_url,
                                                               'audio_url', h.audio_url, 'transcript', h.transcript,
                                                               'change_type', h.change_type, 'changed_at', h.changed_at)
                                            order by h.changed_at)
                           from public.message_history h where h.message_id = w.id)) as item
      from win w left join public.profiles p on p.id = w.sender_id
      union all
      select g.original_created_at, jsonb_build_object(
               'id', g.message_id::text,
               'sender_id', g.sender_id,
               'sender_name', coalesce(p.username, 'Fahrer'),
               'text', g.text,
               'image_url', g.image_url,
               'audio_url', g.audio_url,
               'transcript', g.transcript,
               'created_at', g.original_created_at,
               'reported', false,
               'deleted', true,
               'hard_deleted', true,
               'history', (select jsonb_agg(jsonb_build_object('text', h.text, 'image_url', h.image_url,
                                                               'audio_url', h.audio_url, 'transcript', h.transcript,
                                                               'change_type', h.change_type, 'changed_at', h.changed_at)
                                            order by h.changed_at)
                           from public.message_history h where h.message_id = g.message_id))
      from gone g left join public.profiles p on p.id = g.sender_id
    ) t;
  else
    _chat_id := null;
    _whole := false;
  end if;

  insert into public.reports (reporter_id, reported_id, chat_id, window_chat_id, scope, message_id, message_ids, whole_chat,
                              window_from, window_to, reason, details, context)
  values (_me, _reported, _chat_id, _chat_id, _scope, _selected[1], _selected, _whole, _from, _to,
          left(trim(_reason), 80), nullif(left(trim(coalesce(_details, '')), 1000), ''), _context)
  returning id into _report;

  -- Sofortiger Schutz: die gemeldete Person ist für die meldende Person blockiert
  insert into public.user_blocks (blocker_id, blocked_id) values (_me, _reported) on conflict do nothing;
  delete from public.friendships
  where (user_id = _me and friend_id = _reported) or (user_id = _reported and friend_id = _me);
  return _report;
end;
$$;

-- ---------------------------------------------------------
-- 6) Protokoll für Moderatoren
-- ---------------------------------------------------------
create or replace function public.group_log_add(_chat uuid, _art text, _ziel uuid default null, _details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _ich uuid := auth.uid();
begin
  -- Wird gerade die Gruppe oder das eigene Konto gelöscht, gibt es nichts mehr festzuhalten
  if _ich is null or not exists (select 1 from auth.users where id = _ich)
     or not exists (select 1 from public.chats c where c.id = _chat and c.title is not null and c.user1_id = c.user2_id and c.title <> 'GSRA Official / Community Forum') then
    return;
  end if;
  delete from public.group_log where chat_id = _chat and created_at < now() - interval '90 days';
  insert into public.group_log (chat_id, actor, art, ziel, details)
    values (_chat, _ich, _art, (select u.id from auth.users u where u.id = _ziel), coalesce(jsonb_strip_nulls(_details), '{}'::jsonb));
end;
$$;

create or replace function public.group_log_mitglieder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.chats c where c.id = new.chat_id and c.user1_id = new.user_id) then return null; end if; -- Gründung
    perform public.group_log_add(new.chat_id, case when new.user_id = auth.uid() then 'beigetreten' else 'hinzugefuegt' end, new.user_id,
                                 jsonb_build_object('einladung_von', nullif(current_setting('gsra.einladung_von', true), '')));
  elsif tg_op = 'DELETE' then
    perform public.group_log_add(old.chat_id, case when old.user_id = auth.uid() then 'verlassen' else 'entfernt' end, old.user_id);
  else
    if new.role is distinct from old.role then
      perform public.group_log_add(new.chat_id, case when new.role = 'admin' then 'admin_ja' else 'admin_nein' end, new.user_id);
    end if;
    if new.stumm_bis is distinct from old.stumm_bis then
      perform public.group_log_add(new.chat_id, case when new.stumm_bis > now() then 'stumm' else 'stumm_weg' end, new.user_id,
                                   jsonb_build_object('bis', case when new.stumm_bis > now() then new.stumm_bis end));
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_mitglieder on public.chat_members;
create trigger gsra_group_log_mitglieder after insert or delete or update of role, stumm_bis on public.chat_members
  for each row execute function public.group_log_mitglieder();

create or replace function public.group_log_rollen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.group_log_add(new.chat_id, 'rolle_neu', null, jsonb_build_object('name', new.name, 'dazu', to_jsonb(new.rechte)));
  elsif tg_op = 'DELETE' then
    if exists (select 1 from public.chats where id = old.chat_id) then perform public.group_log_add(old.chat_id, 'rolle_weg', null, jsonb_build_object('name', old.name)); end if;
  elsif new.name is distinct from old.name or new.color is distinct from old.color or new.rechte is distinct from old.rechte then
    perform public.group_log_add(new.chat_id, 'rolle_geaendert', null, jsonb_build_object('name', new.name, 'alt', case when new.name <> old.name then old.name end,
      'dazu', (select jsonb_agg(x) from (select unnest(new.rechte) except select unnest(old.rechte)) d(x)),
      'weg', (select jsonb_agg(x) from (select unnest(old.rechte) except select unnest(new.rechte)) d(x))));
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_rollen on public.group_roles;
create trigger gsra_group_log_rollen after insert or update or delete on public.group_roles for each row execute function public.group_log_rollen();

create or replace function public.group_log_rollenvergabe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _name text;
begin
  if tg_op = 'INSERT' then
    select r.name into _name from public.group_roles r where r.id = new.role_id;
    perform public.group_log_add(new.chat_id, 'rolle_vergeben', new.user_id, jsonb_build_object('name', _name));
  else
    -- Nur echtes Entziehen, nicht die Folge einer gelöschten Rolle oder eines Austritts
    select r.name into _name from public.group_roles r where r.id = old.role_id;
    if _name is not null and exists (select 1 from public.chat_members m where m.chat_id = old.chat_id and m.user_id = old.user_id) then
      perform public.group_log_add(old.chat_id, 'rolle_entzogen', old.user_id, jsonb_build_object('name', _name));
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_rollenvergabe on public.group_member_roles;
create trigger gsra_group_log_rollenvergabe after insert or delete on public.group_member_roles for each row execute function public.group_log_rollenvergabe();

create or replace function public.group_log_sperren()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then perform public.group_log_add(new.chat_id, 'gesperrt', new.user_id);
  elsif exists (select 1 from public.chats where id = old.chat_id) then perform public.group_log_add(old.chat_id, 'entsperrt', old.user_id); end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_sperren on public.group_bans;
create trigger gsra_group_log_sperren after insert or delete on public.group_bans for each row execute function public.group_log_sperren();

create or replace function public.group_log_einstellungen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _alt_rechte  text[] := array['schreiben', 'dateien'];
  _alt_langsam integer := 0;
  _alt_regeln  text;
begin
  if tg_op = 'UPDATE' then _alt_rechte := old.mitglied_rechte; _alt_langsam := old.langsam; _alt_regeln := old.regeln; end if;
  if new.mitglied_rechte @> _alt_rechte and new.mitglied_rechte <@ _alt_rechte and new.langsam = _alt_langsam and new.regeln is not distinct from _alt_regeln then return null; end if;
  perform public.group_log_add(new.chat_id, 'einstellungen', null, jsonb_build_object(
    'dazu', (select jsonb_agg(x) from (select unnest(new.mitglied_rechte) except select unnest(_alt_rechte)) d(x)),
    'weg', (select jsonb_agg(x) from (select unnest(_alt_rechte) except select unnest(new.mitglied_rechte)) d(x)),
    'langsam', case when new.langsam <> _alt_langsam then new.langsam end,
    'regeln', case when new.regeln is distinct from _alt_regeln then case when new.regeln is null then 'weg' when _alt_regeln is null then 'neu' else 'geaendert' end end));
  return null;
end;
$$;
drop trigger if exists gsra_group_log_einstellungen on public.group_settings;
create trigger gsra_group_log_einstellungen after insert or update on public.group_settings for each row execute function public.group_log_einstellungen();

create or replace function public.group_log_gruppe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.title is null or new.user1_id <> new.user2_id then return null; end if;
  if new.title is distinct from old.title then perform public.group_log_add(new.id, 'name', null, jsonb_build_object('alt', left(old.title, 80), 'neu', left(new.title, 80))); end if;
  if new.image_url is distinct from old.image_url then perform public.group_log_add(new.id, 'bild', null, jsonb_build_object('weg', case when new.image_url is null then true end)); end if;
  if new.description is distinct from old.description then perform public.group_log_add(new.id, 'beschreibung'); end if;
  if new.is_public is distinct from old.is_public then perform public.group_log_add(new.id, case when new.is_public then 'oeffentlich' else 'privat' end); end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_gruppe on public.chats;
create trigger gsra_group_log_gruppe after update of title, image_url, description, is_public on public.chats for each row execute function public.group_log_gruppe();

-- Gelöschte Nachrichten: Anpinnen und Stimmen verschwinden mit; löscht jemand anderes, steht es im Protokoll (ohne Text)
create or replace function public.messages_nach_loeschen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.text is not distinct from old.text or new.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then return null; end if;
  delete from public.message_pins where message_id = new.id;
  delete from public.poll_votes where message_id = new.id;
  if new.sender_id is distinct from auth.uid() then
    perform public.group_log_add(new.chat_id, 'nachricht_geloescht', new.sender_id,
      jsonb_build_object('kanal', (select c.name from public.group_channels c where c.id = new.channel_id), 'kanal_id', new.channel_id));
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_messages_nach_loeschen on public.messages;
create trigger gsra_messages_nach_loeschen after update of text on public.messages for each row execute function public.messages_nach_loeschen();

-- 50 Einträge je Seite, neueste zuerst; _vor = Nummer des letzten schon gezeigten Eintrags
create or replace function public.group_log_list(_chat uuid, _vor bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not exists (select 1 from unnest(array['loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen', 'kanaele']) x where public.group_right_of(_chat, auth.uid(), x)) then
    raise exception 'Das Protokoll sehen nur Mitglieder, die diese Gruppe mitverwalten.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'art', l.art, 'am', l.created_at, 'wer', l.actor, 'wer_name', p.username,
                                        'ziel', l.ziel, 'ziel_name', z.username, 'details', l.details) order by l.id desc)
      from (select * from public.group_log g where g.chat_id = _chat and g.created_at > now() - interval '90 days' and (_vor is null or g.id < _vor)
               -- Einträge zu Kanälen, die man selbst nicht sehen darf, bleiben draußen
               -- (auch nach dem Löschen des Kanals; Gründer und Gruppenadmins sehen alles)
               and (g.details ->> 'kanal_id' is null or g.actor = auth.uid() or public.group_rank_of(_chat, auth.uid()) >= 100000 or public.channel_stufe((g.details ->> 'kanal_id')::uuid, auth.uid()) >= 1)
             order by g.id desc limit 50) l
      left join public.profiles p on p.id = l.actor
      left join public.profiles z on z.id = l.ziel), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- 7) Stand einer Gruppe und Rollen: wie 073, dazu Kanäle und die drei neuen Rechte
-- ---------------------------------------------------------
create or replace function public.group_state(_chat uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _rang integer;
  _s    public.group_settings%rowtype;
  _m    public.chat_members%rowtype;
  _seit timestamptz;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  _rang := public.group_rank_of(_chat, _me);
  if _rang < 0 then raise exception 'Diese Gruppe gibt es nicht.'; end if;
  select * into _s from public.group_settings where chat_id = _chat;
  select * into _m from public.chat_members where chat_id = _chat and user_id = _me;
  _seit := coalesce(_m.created_at, (select c.created_at from public.chats c where c.id = _chat), now()); -- was vor dem Beitritt kam, ist nicht „neu“
  return jsonb_build_object(
    'rang', _rang,
    'rechte', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen', 'kanaele', 'anpinnen', 'alle']) x
                where public.group_right_of(_chat, _me, x)),
    'stumm_bis', case when _m.stumm_bis > now() and _rang < 100000 then _m.stumm_bis end,
    'mitglied_rechte', to_jsonb(coalesce(_s.mitglied_rechte, array['schreiben', 'dateien'])),
    'langsam', coalesce(_s.langsam, 0),
    'regeln', _s.regeln,
    'regeln_offen', _s.regeln is not null and _rang < 100000 and (_m.regeln_ok is null or _m.regeln_ok < _s.regeln_stand),
    'rollen', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color, 'rang', r.rang, 'rechte', to_jsonb(r.rechte)) order by r.rang desc), '[]'::jsonb)
                 from public.group_roles r where r.chat_id = _chat),
    'mitglieder', (select coalesce(jsonb_object_agg(m.user_id, jsonb_build_object(
                      'rang', public.group_rank_of(_chat, m.user_id),
                      'stumm_bis', case when m.stumm_bis > now() then m.stumm_bis end,
                      'rollen', (select coalesce(jsonb_agg(mr.role_id), '[]'::jsonb) from public.group_member_roles mr where mr.chat_id = _chat and mr.user_id = m.user_id))), '{}'::jsonb)
                     from public.chat_members m
                    where m.chat_id = _chat
                      and (m.stumm_bis > now() or m.role = 'admin' or exists (select 1 from public.group_member_roles mr where mr.chat_id = _chat and mr.user_id = m.user_id))),
    'gesperrt', case when public.group_right_of(_chat, _me, 'entfernen') then
                  (select coalesce(jsonb_agg(jsonb_build_object('user_id', b.user_id, 'username', p.username, 'seit', b.created_at) order by b.created_at desc), '[]'::jsonb)
                     from public.group_bans b left join public.profiles p on p.id = b.user_id where b.chat_id = _chat) end,
    -- Nur Kanäle, die man sehen darf; „rechte“ bekommt nur, wer Kanäle verwaltet. leer = Gruppe ohne Kanäle
    'kanaele', (select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'thema', k.thema, 'art', k.art, 'langsam', k.langsam, 'stufe', k.stufe,
                    'alle', (select cr.stufe from public.group_channel_rights cr where cr.channel_id = k.id and cr.role_id is null),
                    'pins', (select count(*) from public.message_pins p where p.channel_id = k.id),
                    'neu_am', (select m.created_at from public.messages m where m.channel_id = k.id and m.sender_id is distinct from _me and not public.i_blocked(m.sender_id) order by m.created_at desc limit 1),
                    'gelesen_am', k.gelesen,
                    'erwaehnt', exists (select 1 from public.messages m where m.chat_id = _chat and m.channel_id = k.id and (m.erwaehnt is not null or m.alle_erwaehnt)
                                    and (m.alle_erwaehnt or _me = any (m.erwaehnt)) and m.sender_id is distinct from _me and m.created_at > greatest(now() - interval '30 days', k.gelesen)),
                    'rechte', case when public.group_right_of(_chat, _me, 'kanaele') then
                                (select coalesce(jsonb_agg(jsonb_build_object('rolle', cr.role_id, 'stufe', cr.stufe)), '[]'::jsonb) from public.group_channel_rights cr where cr.channel_id = k.id) end
                  ) order by k.position, k.created_at)
                  from (select c.*, public.channel_stufe(c.id, _me) as stufe,
                               coalesce((select r.last_read_at from public.channel_reads r where r.user_id = _me and r.channel_id = c.id), _seit) as gelesen
                          from public.group_channels c where c.chat_id = _chat) k
                 where k.stufe >= 1),
    'haupt', (select jsonb_build_object('pins', (select count(*) from public.message_pins p where p.chat_id = _chat and p.channel_id is null),
                    'neu_am', (select m.created_at from public.messages m where m.chat_id = _chat and m.channel_id is null and m.sender_id is distinct from _me and not public.i_blocked(m.sender_id) order by m.created_at desc limit 1),
                    'gelesen_am', g.gelesen,
                    'erwaehnt', exists (select 1 from public.messages m where m.chat_id = _chat and m.channel_id is null and (m.erwaehnt is not null or m.alle_erwaehnt)
                                    and (m.alle_erwaehnt or _me = any (m.erwaehnt)) and m.sender_id is distinct from _me and m.created_at > greatest(now() - interval '30 days', g.gelesen)))
                from (select coalesce((select r.last_read_at from public.channel_reads r where r.user_id = _me and r.channel_id = _chat),
                                      (select r.last_read_at from public.chat_reads r where r.user_id = _me and r.chat_id = _chat), _seit) as gelesen) g));
end;
$$;

create or replace function public.group_role_save(_chat uuid, _id uuid, _name text, _color text, _rechte text[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := public.group_require(_chat, 'rollen', 'Du darfst hier keine Rollen verwalten.');
  _rang integer := public.group_rank_of(_chat, _me);
  _alt  public.group_roles%rowtype;
  _neu  text[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(_rechte, '{}')) x);
  _aus  uuid;
begin
  if char_length(btrim(coalesce(_name, ''))) not between 1 and 24 or _name ~ '[[:cntrl:]]' then raise exception 'Der Name der Rolle darf 1 bis 24 Zeichen haben.'; end if;
  if coalesce(_color, '') !~ '^#[0-9a-f]{6}$' then raise exception 'Diese Farbe ist nicht erlaubt.'; end if;
  if not _neu <@ array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen', 'kanaele', 'anpinnen', 'alle'] then raise exception 'Unbekanntes Recht.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-gruppenrollen:' || _chat::text, 0));
  if _id is not null then
    select * into _alt from public.group_roles where id = _id and chat_id = _chat;
    if _alt.id is null then raise exception 'Diese Rolle gibt es nicht mehr.'; end if;
    if _alt.rang >= _rang then raise exception 'Diese Rolle steht nicht unter deiner. Du kannst sie nicht ändern.'; end if;
  elsif (select count(*) from public.group_roles where chat_id = _chat) >= 20 then
    raise exception 'Eine Gruppe kann höchstens 20 Rollen haben.';
  end if;
  -- Niemand vergibt oder entzieht Rechte, die er selbst nicht hat
  if exists (select 1 from (select unnest(_neu) except select unnest(coalesce(_alt.rechte, '{}'))
                            union (select unnest(coalesce(_alt.rechte, '{}')) except select unnest(_neu))) d(x)
              where not public.group_right_of(_chat, _me, d.x)) then
    raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.';
  end if;
  if _id is null then
    -- neue Rollen kommen nach unten, alle anderen rücken eins hoch
    update public.group_roles set rang = rang + 1 where chat_id = _chat;
    insert into public.group_roles (chat_id, name, color, rang, rechte) values (_chat, btrim(_name), _color, 1, _neu) returning id into _aus;
  else
    update public.group_roles set name = btrim(_name), color = _color, rechte = _neu where id = _id returning id into _aus;
  end if;
  return _aus;
end;
$$;

-- ---------------------------------------------------------
-- 8) Kanäle verwalten
-- ---------------------------------------------------------
-- _rechte: [{"rolle": null | "<Rollen-ID>", "stufe": 0..3}]; rolle null = alle Mitglieder. Was fehlt, gilt wie in der Gruppe.
create or replace function public.group_channel_save(_chat uuid, _id uuid, _name text, _thema text, _langsam integer, _rechte jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _me    uuid := public.group_require(_chat, 'kanaele', 'Du darfst hier keine Kanäle verwalten.');
  _rang  integer := public.group_rank_of(_chat, _me);
  _titel text := btrim(regexp_replace(coalesce(_name, ''), '\s+', ' ', 'g'));
  _text  text := nullif(btrim(regexp_replace(coalesce(_thema, ''), '\s+', ' ', 'g')), '');
  _alt   public.group_channels%rowtype;
  _aus   uuid;
  _vor   jsonb;
  _nach  jsonb;
begin
  if char_length(_titel) not between 1 and 32 or _titel ~ '[[:cntrl:]]' then raise exception 'Der Name des Kanals darf 1 bis 32 Zeichen haben.'; end if;
  if lower(_titel) = 'allgemein' then raise exception 'Den Kanal „Allgemein“ gibt es schon – er gehört zu jeder Gruppe.'; end if;
  if char_length(_text) > 200 or _text ~ '[[:cntrl:]]' then raise exception 'Das Thema darf höchstens 200 Zeichen haben.'; end if;
  if _langsam is not null and _langsam not in (0, 5, 10, 30, 60, 300, 900, 3600) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if jsonb_typeof(coalesce(_rechte, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(_rechte, '[]'::jsonb)) > 25
     or exists (select 1 from jsonb_array_elements(coalesce(_rechte, '[]'::jsonb)) r
                 where jsonb_typeof(r) <> 'object' or coalesce(r ->> 'stufe', '') !~ '^[0-3]$'
                    or (r ->> 'rolle' is not null and not exists (select 1 from public.group_roles g where g.chat_id = _chat and g.id::text = r ->> 'rolle')))
     or (select count(*) <> count(distinct coalesce(r ->> 'rolle', '')) from jsonb_array_elements(coalesce(_rechte, '[]'::jsonb)) r) then
    raise exception 'Diese Rechte passen nicht zu den Rollen der Gruppe.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('gsra-kanaele:' || _chat::text, 0));
  if _id is not null then
    select * into _alt from public.group_channels where id = _id and chat_id = _chat;
    -- Wer einen Kanal nicht sehen darf, kann ihn auch nicht ändern
    if _alt.id is null or public.channel_stufe(_id, _me) = 0 then raise exception 'Diesen Kanal gibt es nicht mehr.'; end if;
  elsif (select count(*) from public.group_channels where chat_id = _chat) >= 30 then
    raise exception 'Eine Gruppe kann höchstens 30 Kanäle haben.';
  elsif (select count(*) from public.group_log where chat_id = _chat and actor = _me and art = 'kanal_neu' and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Zu viele neue Kanäle in kurzer Zeit. Bitte versuche es in einer Stunde erneut.';
  end if;
  if exists (select 1 from public.group_channels where chat_id = _chat and lower(name) = lower(_titel) and id is distinct from _id) then
    raise exception 'Einen Kanal mit diesem Namen gibt es schon.';
  end if;

  select coalesce(jsonb_object_agg(coalesce(cr.role_id::text, 'alle'), cr.stufe), '{}'::jsonb) into _vor from public.group_channel_rights cr where cr.channel_id = _id;
  select coalesce(jsonb_object_agg(coalesce(r ->> 'rolle', 'alle'), (r ->> 'stufe')::integer), '{}'::jsonb) into _nach from jsonb_array_elements(coalesce(_rechte, '[]'::jsonb)) r;
  if _rang < 100000 then
    -- Rollen auf oder über dem eigenen Rang bleiben, wie sie sind; moderieren lässt nur, wer selbst löschen darf
    if exists (select 1 from public.group_roles g where g.chat_id = _chat and g.rang >= _rang and (_vor -> g.id::text) is distinct from (_nach -> g.id::text)) then
      raise exception 'Du kannst nur Rechte von Rollen ändern, die unter deiner stehen.';
    end if;
    if not public.group_right_of(_chat, _me, 'loeschen') and exists (select 1 from jsonb_each_text(_nach) n where n.value = '3' and (_vor ->> n.key) is distinct from '3') then
      raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.';
    end if;
  end if;

  if _id is null then
    insert into public.group_channels (chat_id, name, thema, langsam, position)
      values (_chat, _titel, _text, _langsam, coalesce((select max(position) from public.group_channels where chat_id = _chat), 0) + 1) returning id into _aus;
  else
    update public.group_channels set name = _titel, thema = _text, langsam = _langsam where id = _id returning id into _aus;
  end if;
  if _vor is distinct from _nach then
    delete from public.group_channel_rights where channel_id = _aus;
    insert into public.group_channel_rights (channel_id, role_id, stufe)
      select _aus, nullif(n.key, 'alle')::uuid, n.value::smallint from jsonb_each_text(_nach) n;
    if _id is not null then perform public.group_log_add(_chat, 'kanal_rechte', null, jsonb_build_object('name', _titel, 'kanal_id', _aus)); end if;
  end if;
  if public.channel_stufe(_aus, _me) = 0 then raise exception 'Mit diesen Rechten könntest du den Kanal selbst nicht mehr sehen.'; end if;
  update public.chats set kanal_stand = now() where id = _chat;
  return _aus;
end;
$$;

create or replace function public.group_channel_move(_chat uuid, _id uuid, _hoch boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := public.group_require(_chat, 'kanaele', 'Du darfst hier keine Kanäle verwalten.');
begin
  perform pg_advisory_xact_lock(hashtextextended('gsra-kanaele:' || _chat::text, 0));
  if not exists (select 1 from public.group_channels where id = _id and chat_id = _chat) or public.channel_stufe(_id, _me) = 0 then raise exception 'Diesen Kanal gibt es nicht mehr.'; end if;
  -- Getauscht wird mit dem nächsten Kanal, den man selbst sieht; unsichtbare rücken still mit
  with sicht as (
    select c.id, row_number() over (order by c.position, c.created_at) as n from public.group_channels c where c.chat_id = _chat
  ), ich as (select n from sicht where id = _id),
  andere as (
    select s.id, s.n from sicht s, ich where public.channel_stufe(s.id, _me) > 0 and case when _hoch then s.n < ich.n else s.n > ich.n end
     order by case when _hoch then -s.n else s.n end limit 1
  )
  update public.group_channels c set position = case when c.id = _id then coalesce((select n from andere), s.n)
                                                     when c.id = (select id from andere) then (select n from ich) else s.n end
    from sicht s where s.id = c.id;
  update public.chats set kanal_stand = now() where id = _chat;
end;
$$;

create or replace function public.group_channel_delete(_chat uuid, _id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := public.group_require(_chat, 'kanaele', 'Du darfst hier keine Kanäle verwalten.');
begin
  if not exists (select 1 from public.group_channels where id = _id and chat_id = _chat) or public.channel_stufe(_id, _me) = 0 then raise exception 'Diesen Kanal gibt es nicht mehr.'; end if;
  delete from public.group_channels where id = _id; -- Nachrichten gehen mit; Kopien für offene Meldungen hält der Verlauf (180 Tage)
  delete from public.channel_reads where channel_id = _id;
  update public.chats set kanal_stand = now() where id = _chat;
end;
$$;

create or replace function public.group_log_kanaele()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then perform public.group_log_add(new.chat_id, 'kanal_neu', null, jsonb_build_object('name', new.name, 'kanal_id', new.id));
  elsif tg_op = 'DELETE' then
    if exists (select 1 from public.chats where id = old.chat_id) then perform public.group_log_add(old.chat_id, 'kanal_weg', null, jsonb_build_object('name', old.name, 'kanal_id', old.id)); end if;
  elsif new.name <> old.name or new.thema is distinct from old.thema or new.langsam is distinct from old.langsam then
    perform public.group_log_add(new.chat_id, 'kanal_geaendert', null, jsonb_build_object('name', new.name, 'alt', case when new.name <> old.name then old.name end, 'kanal_id', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_kanaele on public.group_channels;
create trigger gsra_group_log_kanaele after insert or update or delete on public.group_channels for each row execute function public.group_log_kanaele();

-- ---------------------------------------------------------
-- 9) Gelesen je Kanal, Chats stummschalten
-- ---------------------------------------------------------
-- Der rote Punkt der Chatliste gilt für die ganze Gruppe (chat_reads), die Punkte in der Kanalleiste je Kanal
create or replace function public.mark_channel_read(_chat uuid, _channel uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_chat_participant(_chat) then return; end if;
  if _channel is not null and not (exists (select 1 from public.group_channels where id = _channel and chat_id = _chat) and public.kanal_lesen(_channel)) then return; end if;
  perform public.mark_chat_read(_chat);
  if exists (select 1 from public.group_channels where chat_id = _chat) then
    insert into public.channel_reads (user_id, channel_id, chat_id, last_read_at) values (auth.uid(), coalesce(_channel, _chat), _chat, now())
    on conflict (user_id, channel_id) do update set last_read_at = excluded.last_read_at;
  end if;
end;
$$;

-- „Alle als gelesen“: alle sichtbaren Kanäle der eigenen Gruppen
create or replace function public.mark_channels_read()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.channel_reads (user_id, channel_id, chat_id, last_read_at)
  select auth.uid(), x.kanal, x.chat, now()
    from (select c.id as kanal, c.chat_id as chat from public.group_channels c
           where c.chat_id in (select public.eigene_chat_ids(false)) and public.kanal_lesen(c.id)
          union
          select c.chat_id, c.chat_id from public.group_channels c where c.chat_id in (select public.eigene_chat_ids(false))) x
   where auth.uid() is not null
  on conflict (user_id, channel_id) do update set last_read_at = excluded.last_read_at;
$$;

-- _stunden: 0 = wieder an, sonst 1, 8, 24, 168 oder 87600 (bis auf Weiteres)
create or replace function public.chat_mute(_chat uuid, _stunden integer)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare _bis timestamptz;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.is_chat_participant(_chat) then raise exception 'Diesen Chat gibt es nicht.'; end if;
  if _stunden is null or _stunden not in (0, 1, 8, 24, 168, 87600) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if _stunden = 0 then
    delete from public.chat_mutes where user_id = auth.uid() and chat_id = _chat;
    return null;
  end if;
  insert into public.chat_mutes (user_id, chat_id, bis) values (auth.uid(), _chat, now() + make_interval(hours => _stunden))
  on conflict (user_id, chat_id) do update set bis = excluded.bis returning bis into _bis;
  return _bis;
end;
$$;

drop policy if exists "Eigene Stummschaltungen" on public.chat_mutes;
create policy "Eigene Stummschaltungen" on public.chat_mutes for select to authenticated using (user_id = auth.uid());
drop policy if exists "Eigener Lesestand je Kanal" on public.channel_reads;
create policy "Eigener Lesestand je Kanal" on public.channel_reads for select to authenticated using (user_id = auth.uid());
drop policy if exists "Angepinntes im eigenen Chat" on public.message_pins;
create policy "Angepinntes im eigenen Chat" on public.message_pins for select to authenticated
  using (public.is_chat_participant(chat_id) and (channel_id is null or public.kanal_lesen(channel_id)));
grant select on public.chat_mutes, public.channel_reads, public.message_pins to authenticated;

create or replace function public.chat_uebersicht()
returns table (chat jsonb, letzte jsonb, reaktionen jsonb, bearbeitet jsonb, fremd_am timestamptz, gelesen_am timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  select x.* from (
  select to_jsonb(c) || jsonb_build_object(
           'erwaehnt', exists (select 1 from public.messages m
                                where m.chat_id = c.id and (m.erwaehnt is not null or m.alle_erwaehnt) and (m.alle_erwaehnt or auth.uid() = any (m.erwaehnt))
                                  and m.sender_id is distinct from auth.uid()
                                  and m.created_at > greatest(now() - interval '30 days', coalesce(
                                        (select k.last_read_at from public.channel_reads k where k.user_id = auth.uid() and k.channel_id = coalesce(m.channel_id, m.chat_id)),
                                        case when m.channel_id is null then (select g.last_read_at from public.chat_reads g where g.chat_id = c.id and g.user_id = auth.uid()) end,
                                        (select b.created_at from public.chat_members b where b.chat_id = c.id and b.user_id = auth.uid()), '-infinity'::timestamptz))),
           'pins', (select count(*) from public.message_pins p where p.chat_id = c.id and p.channel_id is null),
           'stumm_bis', (select s.bis from public.chat_mutes s where s.chat_id = c.id and s.user_id = auth.uid() and s.bis > now())) as chat,
         (select jsonb_build_object('id', m.id, 'created_at', m.created_at, 'sender_id', m.sender_id, 'text', left(m.text, 300), 'channel_id', m.channel_id)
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
             left join public.chat_mutes s on s.chat_id = k.id and s.user_id = _ich and s.bis > now() -- stumm: nur eigene Erwähnungen
            where exists (select 1 from public.messages m
                           where m.chat_id = k.id
                             and m.sender_id is distinct from _ich
                             and (s.bis is null or _ich = any (m.erwaehnt))
                             and m.created_at > greatest(now() - interval '30 days', coalesce(r.last_read_at, '-infinity'::timestamptz)))
               -- Willkommensnachricht im offiziellen Forum: gilt als neu, bis es einmal geöffnet wurde
               or (r.last_read_at is null and s.bis is null and k.id = public.offizielles_forum_id())
         );
end;
$$;

-- ---------------------------------------------------------
-- 10) Anpinnen
-- ---------------------------------------------------------
create or replace function public.kann_anpinnen(_chat uuid, _channel uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.chats c where c.id = _chat and case
      when c.title = 'GSRA Official / Community Forum' and c.user1_id = c.user2_id then public.is_site_admin()
      when c.title is not null and c.user1_id = c.user2_id then
        public.group_right(_chat, 'anpinnen') and (_channel is null or public.kanal_lesen(_channel)) or (_channel is not null and public.channel_stufe(_channel, auth.uid()) >= 3)
      else auth.uid() in (c.user1_id, c.user2_id) end);
$$;

create or replace function public.message_pin(_message public.messages.id%type, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _m    record;
  _name text;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  select m.id, m.chat_id, m.channel_id, m.text, m.system_art into _m from public.messages m where m.id = _message;
  if not public.kann_anpinnen(_m.chat_id, _m.channel_id) then raise exception 'Du darfst hier nichts anpinnen.'; end if;
  if not coalesce(_an, false) then
    delete from public.message_pins where message_id = _message;
    return;
  end if;
  if _m.system_art is not null or _m.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
    raise exception 'Diese Nachricht lässt sich nicht anpinnen.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-pins:' || coalesce(_m.channel_id, _m.chat_id)::text, 0));
  if (select count(*) from public.message_pins p where p.chat_id = _m.chat_id and p.channel_id is not distinct from _m.channel_id) >= 50 then
    raise exception 'Hier sind schon 50 Nachrichten angepinnt. Bitte löse zuerst eine.';
  end if;
  insert into public.message_pins (message_id, chat_id, channel_id, pinned_by) values (_message, _m.chat_id, _m.channel_id, auth.uid()) on conflict do nothing;
  if found and _m.chat_id is distinct from public.offizielles_forum_id() then
    select username into _name from public.profiles where id = auth.uid();
    insert into public.messages (chat_id, channel_id, sender_id, text, reply_to, system_art)
      values (_m.chat_id, _m.channel_id, auth.uid(), coalesce(_name, 'Fahrer') || ' hat eine Nachricht angepinnt.', _message, 'pin');
  end if;
end;
$$;

create or replace function public.message_pins_list(_chat uuid, _channel uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() or not public.is_chat_participant(_chat) or (_channel is not null and not public.kanal_lesen(_channel)) then null
    else jsonb_build_object('darf', public.kann_anpinnen(_chat, _channel), 'liste', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'sender_id', m.sender_id, 'text', left(m.text, 400), 'created_at', m.created_at, 'bild', m.image_url is not null,
                                          'ton', m.audio_url is not null, 'pinned_by', p.pinned_by, 'pinned_at', p.created_at) order by p.created_at desc)
        from public.message_pins p join public.messages m on m.id = p.message_id
       where p.chat_id = _chat and p.channel_id is not distinct from _channel and public.nachricht_sichtbar(m.id)), '[]'::jsonb)) end;
$$;

create or replace function public.group_log_pins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _von uuid;
begin
  if tg_op = 'INSERT' then
    select m.sender_id into _von from public.messages m where m.id = new.message_id;
    perform public.group_log_add(new.chat_id, 'angepinnt', _von, jsonb_build_object('kanal', (select c.name from public.group_channels c where c.id = new.channel_id), 'kanal_id', new.channel_id));
  else
    -- Nur echtes Lösen, nicht die Folge einer gelöschten Nachricht
    select m.sender_id into _von from public.messages m where m.id = old.message_id
       and m.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht');
    if _von is not null then
      perform public.group_log_add(old.chat_id, 'geloest', _von, jsonb_build_object('kanal', (select c.name from public.group_channels c where c.id = old.channel_id), 'kanal_id', old.channel_id));
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_group_log_pins on public.message_pins;
create trigger gsra_group_log_pins after insert or delete on public.message_pins for each row execute function public.group_log_pins();

-- ---------------------------------------------------------
-- 11) Einladungslinks
-- ---------------------------------------------------------
create or replace function public.group_invite_create(_chat uuid, _stunden integer, _max integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := public.group_require(_chat, 'einladen', 'Du darfst hier niemanden einladen.');
  _code text;
  _bis  timestamptz;
begin
  if _stunden is null or _stunden not in (1, 24, 168, 720) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if _max is null or _max not in (0, 1, 5, 10, 25, 50, 100) then raise exception 'Bitte wähle eine der angebotenen Zahlen.'; end if;
  delete from public.group_invites where chat_id = _chat and expires_at < now() - interval '30 days';
  if (select count(*) from public.group_invites where created_by = _me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Zu viele neue Einladungen in kurzer Zeit. Bitte versuche es in einer Stunde erneut.';
  end if;
  if (select count(*) from public.group_invites where chat_id = _chat and revoked_at is null and expires_at > now()) >= 50 then
    raise exception 'Diese Gruppe hat schon 50 gültige Einladungen. Bitte beende zuerst eine.';
  end if;
  _code := left(translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', 'xyz'), 12); -- 66 zufällige Bit
  insert into public.group_invites (code, chat_id, created_by, expires_at, max_uses) values (_code, _chat, _me, now() + make_interval(hours => _stunden), _max)
    returning expires_at into _bis;
  perform public.group_log_add(_chat, 'einladung_neu', null, jsonb_build_object('bis', _bis, 'max', nullif(_max, 0)));
  return jsonb_build_object('code', _code, 'bis', _bis, 'max', _max, 'genutzt', 0);
end;
$$;

-- Eigene Einladungen; wer die Gruppe verwaltet, sieht alle
create or replace function public.group_invite_list(_chat uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := public.group_require(_chat, 'einladen', 'Du darfst hier niemanden einladen.');
  _alle boolean := public.group_right_of(_chat, _me, 'gruppe');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('code', i.code, 'bis', i.expires_at, 'max', i.max_uses, 'genutzt', i.uses, 'von', i.created_by, 'von_name', p.username) order by i.created_at desc)
      from public.group_invites i left join public.profiles p on p.id = i.created_by
     where i.chat_id = _chat and i.revoked_at is null and i.expires_at > now() and (i.max_uses = 0 or i.uses < i.max_uses) and (_alle or i.created_by = _me)), '[]'::jsonb);
end;
$$;

create or replace function public.group_invite_revoke(_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _i public.group_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _i from public.group_invites where code = _code;
  if _i.code is null or not (public.group_right(_i.chat_id, 'gruppe') or (_i.created_by = auth.uid() and public.group_rank_of(_i.chat_id, auth.uid()) >= 0)) then
    raise exception 'Diese Einladung gibt es nicht mehr.';
  end if;
  update public.group_invites set revoked_at = now() where code = _code and revoked_at is null;
  if found then perform public.group_log_add(_i.chat_id, 'einladung_weg', _i.created_by); end if;
end;
$$;

-- Vorschau vor dem Beitritt. Abgelaufen, beendet, aufgebraucht oder erfunden: immer dieselbe Meldung
create or replace function public.group_invite_info(_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare _aus jsonb;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select jsonb_build_object('chat', c.id, 'titel', c.title, 'bild', c.image_url, 'beschreibung', left(c.description, 300), 'oeffentlich', coalesce(c.is_public, false),
                            'mitglieder', (select count(*) from public.chat_members m where m.chat_id = c.id), 'von', p.username, 'bis', i.expires_at,
                            'dabei', public.group_rank_of(c.id, auth.uid()) >= 0)
    into _aus
    from public.group_invites i join public.chats c on c.id = i.chat_id left join public.profiles p on p.id = i.created_by
   where i.code = _code and ((i.revoked_at is null and i.expires_at > now() and (i.max_uses = 0 or i.uses < i.max_uses)
                              and not exists (select 1 from public.group_bans b where b.chat_id = c.id and b.user_id = auth.uid()))
                             or public.group_rank_of(c.id, auth.uid()) >= 0);
  if _aus is null then raise exception 'Diese Einladung ist abgelaufen oder ungültig. Bitte lass dir einen neuen Link schicken.'; end if;
  return _aus;
end;
$$;

create or replace function public.group_invite_join(_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _i    public.group_invites%rowtype;
  _name text;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _i from public.group_invites where code = _code for update; -- gleichzeitige Beitritte zählen nacheinander
  if _i.code is not null and public.group_rank_of(_i.chat_id, auth.uid()) >= 0 then return _i.chat_id; end if;
  if _i.code is null or _i.revoked_at is not null or _i.expires_at <= now() or (_i.max_uses > 0 and _i.uses >= _i.max_uses)
     or exists (select 1 from public.group_bans where chat_id = _i.chat_id and user_id = auth.uid()) then
    raise exception 'Diese Einladung ist abgelaufen oder ungültig. Bitte lass dir einen neuen Link schicken.';
  end if;
  perform set_config('gsra.einladung_von', coalesce((select username from public.profiles where id = _i.created_by), ''), true);
  insert into public.chat_members (chat_id, user_id, role, added_by) values (_i.chat_id, auth.uid(), 'member', _i.created_by) on conflict (chat_id, user_id) do nothing;
  if found then
    update public.group_invites set uses = uses + 1 where code = _code;
    select username into _name from public.profiles where id = auth.uid();
    insert into public.messages (chat_id, sender_id, text) values (_i.chat_id, auth.uid(), coalesce(_name, 'Fahrer') || ' ist dem Forum beigetreten.');
  end if;
  perform set_config('gsra.einladung_von', '', true);
  return _i.chat_id;
end;
$$;

-- ---------------------------------------------------------
-- 12) Umfragen
-- ---------------------------------------------------------
create or replace function public.poll_state(_messages text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _t   text;
  _id  public.messages.id%type;
  _aus jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or public.is_banned() then return _aus; end if;
  foreach _t in array coalesce(_messages[1:20], '{}') loop
    begin
      _id := _t;
    exception when others then
      continue; -- keine gültige Nummer
    end;
    if not public.nachricht_sichtbar(_id) then continue; end if;
    _aus := _aus || coalesce((
      select jsonb_build_object(_t, jsonb_build_object(
               'zahlen', (select jsonb_agg((select count(*) from public.poll_votes v where v.message_id = m.id and (n.i - 1)::smallint = any (v.wahl)) order by n.i)
                            from generate_series(1, jsonb_array_length(m.umfrage -> 'optionen')) n(i)),
               'personen', (select count(*) from public.poll_votes v where v.message_id = m.id),
               'meine', coalesce((select to_jsonb(v.wahl) from public.poll_votes v where v.message_id = m.id and v.user_id = auth.uid()), '[]'::jsonb),
               'bis', m.umfrage -> 'bis'))
        from public.messages m where m.id = _id and m.umfrage is not null), '{}'::jsonb);
  end loop;
  return _aus;
end;
$$;

-- _wahl: Nummern der Antworten ab 0; leer = Stimme zurückziehen
create or replace function public.poll_vote(_message public.messages.id%type, _wahl integer[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _u    jsonb;
  _neu  smallint[] := (select array_agg(distinct x::smallint order by x::smallint) from unnest(_wahl[1:10]) x where x between 0 and 9);
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.nachricht_sichtbar(_message) then select m.umfrage into _u from public.messages m where m.id = _message; end if;
  if _u is null then raise exception 'Diese Umfrage gibt es nicht mehr.'; end if;
  if (_u ->> 'bis')::timestamptz <= now() then raise exception 'Diese Umfrage ist beendet.'; end if;
  if _neu is null then
    delete from public.poll_votes where message_id = _message and user_id = auth.uid();
  else
    if _neu[cardinality(_neu)] >= jsonb_array_length(_u -> 'optionen') then raise exception 'Diese Antwort gibt es nicht.'; end if;
    if cardinality(_neu) > 1 and not (_u -> 'mehrfach' = 'true'::jsonb) then raise exception 'Bei dieser Umfrage ist nur eine Antwort möglich.'; end if;
    insert into public.poll_votes (message_id, user_id, wahl) values (_message, auth.uid(), _neu)
    on conflict (message_id, user_id) do update set wahl = excluded.wahl, created_at = now();
  end if;
  return public.poll_state(array[_message::text]);
end;
$$;

-- Wer hat was gewählt? Das sehen alle, die die Umfrage sehen (steht so auch unter jeder Umfrage)
create or replace function public.poll_who(_message public.messages.id%type)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.nachricht_sichtbar(_message) and not public.is_banned() then coalesce((
    select jsonb_agg(jsonb_build_object('user_id', v.user_id, 'username', p.username, 'wahl', to_jsonb(v.wahl)) order by v.created_at)
      from (select * from public.poll_votes x where x.message_id = _message order by x.created_at limit 500) v left join public.profiles p on p.id = v.user_id), '[]'::jsonb) end;
$$;

create or replace function public.poll_end(_message public.messages.id%type)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _m record;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.nachricht_sichtbar(_message) then select m.chat_id, m.channel_id, m.sender_id, m.umfrage into _m from public.messages m where m.id = _message; end if;
  if _m.umfrage is null then raise exception 'Diese Umfrage gibt es nicht mehr.'; end if;
  if _m.sender_id <> auth.uid() and not public.group_can_delete(_m.chat_id, _m.sender_id)
     and not (_m.channel_id is not null and public.kanal_can_delete(_m.channel_id, _m.chat_id, _m.sender_id)) then
    raise exception 'Beenden kann nur, wer die Umfrage gestartet hat, oder ein Moderator.';
  end if;
  update public.messages set umfrage = jsonb_set(umfrage, '{bis}', to_jsonb(now()))
   where id = _message and ((umfrage ->> 'bis') is null or (umfrage ->> 'bis')::timestamptz > now());
end;
$$;

-- ---------------------------------------------------------
-- 13) Rechte der Funktionen: Gäste nichts, interne auch für Angemeldete nicht
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'kanal_lesen', 'can_post_in_channel', 'nachricht_sichtbar', 'channel_post_check', 'umfrage_pruefen', 'erwaehnungen_pruefen', 'kanal_can_delete',
      'kanal_aus_dateiname', 'group_log_list', 'group_channel_save', 'group_channel_move', 'group_channel_delete', 'mark_channel_read', 'mark_channels_read', 'chat_mute',
      'message_pin', 'message_pins_list', 'group_invite_create', 'group_invite_list', 'group_invite_revoke',
      'group_invite_info', 'group_invite_join', 'poll_state', 'poll_vote', 'poll_who', 'poll_end',
      'channel_stufe', 'kann_anpinnen', 'group_log_add', 'group_log_mitglieder', 'group_log_rollen', 'group_log_rollenvergabe', 'group_log_sperren',
      'group_log_einstellungen', 'group_log_gruppe', 'group_log_kanaele', 'group_log_pins', 'messages_nach_loeschen']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('channel_stufe', 'kann_anpinnen', 'messages_nach_loeschen') and (f.proname !~ '^group_log' or f.proname = 'group_log_list') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Kanäle, Anpinnen, Einladungen, Protokoll 079' as pruefung,
       case when to_regprocedure('public.group_channel_save(uuid, uuid, text, text, integer, jsonb)') is not null
             and to_regprocedure('public.group_invite_join(text)') is not null
             and to_regprocedure('public.group_log_list(uuid, bigint)') is not null
             and to_regprocedure('public.poll_state(text[])') is not null
             and pg_get_functiondef('public.group_state(uuid)'::regprocedure) like '%kanaele%'
             and pg_get_functiondef('public.chat_uebersicht()'::regprocedure) like '%erwaehnt%'
             and (select count(*) from pg_trigger where tgname in ('gsra_messages_zusatz_guard', 'gsra_messages_nach_loeschen', 'gsra_group_log_mitglieder', 'gsra_group_log_rollen',
                    'gsra_group_log_rollenvergabe', 'gsra_group_log_sperren', 'gsra_group_log_einstellungen', 'gsra_group_log_gruppe', 'gsra_group_log_kanaele', 'gsra_group_log_pins')) = 10
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Kanäle liest und beschreibt nur, wer Zugang hat',
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'messages' and policyname = 'GSRA: Kanäle nur mit Zugang' and permissive = 'RESTRICTIVE')
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'messages' and policyname = 'Schreiben nur als Teilnehmer'
                          and permissive = 'RESTRICTIVE' and with_check like '%can_post_in_channel%')
            then 'ja' else 'NEIN' end
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.group_channels', 'select')
             and not has_table_privilege('authenticated', 'public.group_channel_rights', 'select')
             and not has_table_privilege('authenticated', 'public.group_invites', 'select')
             and not has_table_privilege('authenticated', 'public.group_log', 'select')
             and not has_table_privilege('authenticated', 'public.poll_votes', 'select')
             and not has_table_privilege('authenticated', 'public.message_pins', 'insert')
             and not has_function_privilege('authenticated', 'public.channel_stufe(uuid, uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.group_log_add(uuid, text, uuid, jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.group_invite_info(text)', 'execute')
             and not has_function_privilege('anon', 'public.group_state(uuid)', 'execute')
            then 'ja' else 'NEIN' end;
