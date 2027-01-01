-- =========================================================
-- GSRA – 091: Rollen und Rechte auf dem Niveau der großen Messenger (Wunsch 01.01.2027)
-- =========================================================
--  * 21 statt 11 Rechte. Neu: links, reagieren, umfragen, sprechen, video, spitzname (eigener), langsam_frei,
--    sprachleitung (im Anruf stummschalten und entfernen), spitznamen (von anderen), protokoll (ansehen).
--    Alles, was Mitglieder bisher durften, dürfen sie weiter: Bestehende Gruppen und Rollen werden einmal ergänzt.
--  * Rollen können sich Mitglieder selbst geben (nur Rollen ohne Verwaltungsrechte), man kann Rollen erwähnen, sie in der
--    Mitgliederliste getrennt anzeigen und auf Zeit vergeben. Höchstens 50 statt 20 Rollen.
--  * Spitznamen je Gruppe. Niemand kann damit wie ein anderes Mitglied oder wie das GSRA-Team heißen.
--  * Automatischer Schutz: gesperrte Wörter und eine Wartezeit für Links von neuen Mitgliedern.
--  * Gruppe übergeben: Der Gründer kann sie einem Mitglied überlassen.
-- Die alten Funktionen bleiben, damit auch ältere App-Fassungen weiter speichern können (neue Rechte bleiben dabei erhalten).
-- Voraussetzung: 090. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Spalten
-- ---------------------------------------------------------
do $$
declare c text; _neu boolean;
begin
  for c in select conname from pg_constraint where conrelid = 'public.group_roles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%schreiben%' loop
    execute format('alter table public.group_roles drop constraint %I', c);
  end loop;
  alter table public.group_roles add constraint group_roles_rechte_check check (rechte <@ array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen', 'anpinnen', 'alle', 'langsam_frei', 'loeschen', 'stumm', 'entfernen', 'sprachleitung', 'spitznamen', 'protokoll', 'kanaele', 'gruppe', 'rollen']::text[]);
  for c in select conname from pg_constraint where conrelid = 'public.group_settings'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%schreiben%' loop
    execute format('alter table public.group_settings drop constraint %I', c);
  end loop;
  alter table public.group_settings add constraint group_settings_rechte_check check (mitglied_rechte <@ array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen']::text[]);
  alter table public.group_settings alter column mitglied_rechte set default array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname'];

  _neu := not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'group_settings' and column_name = 'wortfilter');
  alter table public.group_settings add column if not exists wortfilter text[] not null default '{}';
  alter table public.group_settings add column if not exists links_warten integer not null default 0;
  alter table public.group_roles add column if not exists selbst boolean not null default false;
  alter table public.group_roles add column if not exists erwaehnbar boolean not null default false;
  alter table public.group_roles add column if not exists getrennt boolean not null default false;
  alter table public.group_member_roles add column if not exists bis timestamptz;
  alter table public.chat_members add column if not exists spitzname text;
  alter table public.messages add column if not exists rollen_erwaehnt uuid[];
  alter table public.anruf_teilnehmer add column if not exists zwang_stumm boolean not null default false;
  if _neu then -- nur beim ersten Mal: Niemand verliert etwas, was er bisher durfte
    execute $q$update public.group_settings set mitglied_rechte = (select array_agg(distinct x) from unnest(mitglied_rechte || array['reagieren', 'sprechen', 'video', 'spitzname']
      || case when 'schreiben' = any (mitglied_rechte) then array['links', 'umfragen'] else '{}'::text[] end) x)$q$;
    update public.group_roles set rechte = (select array_agg(distinct x) from unnest(rechte || array['links', 'umfragen', 'sprechen']) x) where 'schreiben' = any (rechte);
    update public.group_roles set rechte = array_append(rechte, 'sprachleitung') where 'stumm' = any (rechte) and not 'sprachleitung' = any (rechte);
    update public.group_roles set rechte = array_append(rechte, 'langsam_frei') where 'loeschen' = any (rechte) and not 'langsam_frei' = any (rechte);
  end if;
end $$;
alter table public.group_settings drop constraint if exists group_settings_wortfilter_check;
alter table public.group_settings add constraint group_settings_wortfilter_check check (cardinality(wortfilter) <= 200);
alter table public.group_settings drop constraint if exists group_settings_links_warten_check;
alter table public.group_settings add constraint group_settings_links_warten_check check (links_warten in (0, 1, 24, 72, 168));
alter table public.chat_members drop constraint if exists chat_members_spitzname_check;
alter table public.chat_members add constraint chat_members_spitzname_check check (spitzname is null or (char_length(spitzname) between 2 and 32 and spitzname !~ '[[:cntrl:]]'));
create index if not exists group_member_roles_bis_idx on public.group_member_roles (bis) where bis is not null;
create unique index if not exists chat_members_spitzname_idx on public.chat_members (chat_id, lower(spitzname)) where spitzname is not null;

-- ---------------------------------------------------------
-- 2) Rang und Rechte (Rollen auf Zeit zählen nur bis zu ihrem Ende)
-- ---------------------------------------------------------
create or replace function public.group_mitglied_rechte(_chat uuid)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select s.mitglied_rechte from public.group_settings s where s.chat_id = _chat), array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname']);
$$;

create or replace function public.group_rank_of(_chat uuid, _user uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not exists (select 1 from public.chats c where c.id = _chat and c.title is not null and c.user1_id = c.user2_id
                                                     and c.title <> 'GSRA Official / Community Forum') then -1
    when exists (select 1 from public.chats c where c.id = _chat and c.user1_id = _user) then 1000000
    when exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = _user and m.role = 'admin') then 100000
    when exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = _user) then
      coalesce((select max(r.rang) from public.group_member_roles mr join public.group_roles r on r.id = mr.role_id
                 where mr.chat_id = _chat and mr.user_id = _user and (mr.bis is null or mr.bis > now())), 0)
    else -1
  end;
$$;

create or replace function public.group_right_of(_chat uuid, _user uuid, _recht text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when r.rang < 0 then false
    when r.rang >= 100000 then true
    when _recht in ('schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video')
         and exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = _user and m.stumm_bis > now()) then false
    else _recht = any (public.group_mitglied_rechte(_chat))
      or exists (select 1 from public.group_member_roles mr join public.group_roles g on g.id = mr.role_id
                  where mr.chat_id = _chat and mr.user_id = _user and (mr.bis is null or mr.bis > now()) and _recht = any (g.rechte))
  end
  from (select public.group_rank_of(_chat, _user) as rang) r;
$$;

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
            where cr.channel_id = _channel and mr.chat_id = k.chat_id and mr.user_id = _user and (mr.bis is null or mr.bis > now())),
          (select cr.stufe::integer from public.group_channel_rights cr where cr.channel_id = _channel and cr.role_id is null),
          case when 'schreiben' = any (coalesce((select s.mitglied_rechte from public.group_settings s where s.chat_id = k.chat_id), array['schreiben', 'dateien']))
                 or exists (select 1 from public.group_member_roles mr join public.group_roles g on g.id = mr.role_id
                             where mr.chat_id = k.chat_id and mr.user_id = _user and (mr.bis is null or mr.bis > now()) and 'schreiben' = any (g.rechte)) then 2 else 1 end)
      end
      from (select c.chat_id, public.group_rank_of(c.chat_id, _user) as rang from public.group_channels c where c.id = _channel) k), 0);
$$;

-- Darf ich das hier? In Einzelchats und im offiziellen Forum gelten keine Gruppenrechte
create or replace function public.group_darf(_chat uuid, _recht text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (public.group_rank_of(_chat, auth.uid()) < 0 or public.group_right_of(_chat, auth.uid(), _recht));
$$;

-- ---------------------------------------------------------
-- 3) Nachrichten: Links, gesperrte Wörter, Umfragen, Reaktionen, Rollen erwähnen
-- ---------------------------------------------------------
create or replace function public.group_inhalt_check(_chat uuid, _text text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _rang integer := public.group_rank_of(_chat, _me);
  _s    public.group_settings%rowtype;
  _t    text;
  _w    text;
  _seit timestamptz;
begin
  if _rang < 0 or _rang >= 100000 or _text is null then return; end if;
  select * into _s from public.group_settings where chat_id = _chat;
  -- Unsichtbare Zeichen zählen nicht: „W\u200bort“ ist „Wort“
  _t := lower(regexp_replace(_text, '[\u200B-\u200F\u2060\uFEFF\u00AD]', '', 'g'));
  if _t ~ '(https?://|www\.)[^[:space:]]' then
    if not public.group_right_of(_chat, _me, 'links') then raise exception 'In dieser Gruppe darfst du keine Links senden.'; end if;
    if coalesce(_s.links_warten, 0) > 0 and not public.group_right_of(_chat, _me, 'loeschen') then
      select m.created_at into _seit from public.chat_members m where m.chat_id = _chat and m.user_id = _me;
      if _seit > now() - make_interval(hours => _s.links_warten) then
        raise exception 'Neue Mitglieder können hier erst nach % Links senden.', case _s.links_warten when 1 then 'einer Stunde' when 24 then 'einem Tag' when 72 then 'drei Tagen' else 'einer Woche' end;
      end if;
    end if;
  end if;
  if cardinality(coalesce(_s.wortfilter, '{}')) > 0 and not public.group_right_of(_chat, _me, 'loeschen') then
    foreach _w in array _s.wortfilter loop
      if _t ~ ('(^|[^[:alnum:]])' || regexp_replace(rtrim(_w, '*'), '([^[:alnum:][:space:]])', '\\\1', 'g') || case when right(_w, 1) = '*' then '' else '($|[^[:alnum:]])' end) then
        raise exception 'Deine Nachricht enthält ein Wort, das in dieser Gruppe nicht erlaubt ist.';
      end if;
    end loop;
  end if;
end;
$$;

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
  if _pause > 0 and _stufe < 3 and not public.group_right_of(_chat, _me, 'langsam_frei') then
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
    perform public.group_inhalt_check(new.chat_id, concat_ws(' ', new.text, new.umfrage::text, to_jsonb(new) ->> 'liste'));
  elsif old.sender_id = auth.uid() and new.text is distinct from old.text
        and new.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht') then
    perform public.channel_post_check(new.chat_id, new.channel_id, false, false); -- Stummgeschaltete ändern auch alte Beiträge nicht mehr
    perform public.group_inhalt_check(new.chat_id, new.text);
  end if;
  return new;
end;
$$;

create or replace function public.messages_reaktion_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and new.reactions is not distinct from old.reactions and (to_jsonb(new) ->> 'last_reaction_emoji') is not distinct from (to_jsonb(old) ->> 'last_reaction_emoji') then return new; end if;
  if jsonb_typeof(coalesce(new.reactions, '{}'::jsonb)) not in ('object', 'null') then raise exception 'Diese Reaktion ist ungültig.'; end if;
  if exists (select 1 from jsonb_each(case when jsonb_typeof(new.reactions) = 'object' then new.reactions else '{}'::jsonb end) r
              where (tg_op = 'INSERT' or (old.reactions -> r.key) is distinct from r.value) -- schon Vorhandenes hindert andere nicht
                and (jsonb_typeof(r.value) <> 'string' or char_length(r.value #>> '{}') not between 1 and 20 or (r.value #>> '{}') ~ '[<>&"''\\]'))
     or char_length(coalesce(to_jsonb(new) ->> 'last_reaction_emoji', '')) > 20 or coalesce(to_jsonb(new) ->> 'last_reaction_emoji', '') ~ '[<>&"''\\]' then
    raise exception 'Diese Reaktion ist ungültig.';
  end if;
  -- Zurücknehmen geht immer, neu reagieren nur mit dem Recht dazu
  if tg_op = 'UPDATE' and (case when jsonb_typeof(new.reactions) = 'object' then new.reactions else '{}'::jsonb end) ? auth.uid()::text and not public.group_darf(new.chat_id, 'reagieren') then
    raise exception 'In dieser Gruppe darfst du nicht reagieren.';
  end if;
  return new;
end;
$$;

-- Wen trifft „@Rolle“? Höchstens 200 Mitglieder, nur solche mit Zugang zum Kanal
create or replace function public.rollen_erwaehnen(_chat uuid, _channel uuid, _rollen uuid[], _dazu uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with r as (
    select g.id from public.group_roles g
     where g.chat_id = _chat and g.id = any (_rollen[1:5]) and auth.uid() is not null and public.is_chat_participant(_chat)
       and (g.erwaehnbar or public.group_right_of(_chat, auth.uid(), 'alle'))
  ), p as (
    select distinct mr.user_id from public.group_member_roles mr join r on r.id = mr.role_id
     where mr.chat_id = _chat and mr.user_id <> auth.uid() and (mr.bis is null or mr.bis > now()) and (_channel is null or public.channel_stufe(_channel, mr.user_id) >= 1) limit 200
  )
  select jsonb_build_object('rollen', (select jsonb_agg(id) from r), 'personen', (select jsonb_agg(x) from (select unnest(coalesce(_dazu, '{}')) union select user_id from p) u(x)));
$$;

create or replace function public.messages_zusatz_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare _pfad text; _r jsonb;
begin
  if tg_op = 'UPDATE' then
    if current_user = 'authenticated' and (new.channel_id is distinct from old.channel_id or new.umfrage is distinct from old.umfrage
         or new.erwaehnt is distinct from old.erwaehnt or new.rollen_erwaehnt is distinct from old.rollen_erwaehnt or new.alle_erwaehnt is distinct from old.alle_erwaehnt
         or new.weitergeleitet is distinct from old.weitergeleitet or new.system_art is distinct from old.system_art) then
      raise exception 'Kanal, Umfrage und Erwähnungen einer Nachricht lassen sich nicht ändern.';
    end if;
    if new.text is distinct from old.text and new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                                           'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.umfrage := null;
      new.erwaehnt := null;
      new.rollen_erwaehnt := null;
      new.alle_erwaehnt := false;
    end if;
    return new;
  end if;

  if current_user = 'authenticated' then new.system_art := null; end if;
  if new.umfrage is not null then
    if (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null or (to_jsonb(new) ->> 'file_path') is not null then
      raise exception 'Eine Umfrage kann keine Dateien enthalten.';
    end if;
    if current_user = 'authenticated' and not public.group_darf(new.chat_id, 'umfragen') then raise exception 'In dieser Gruppe darfst du keine Umfragen starten.'; end if;
    new.umfrage := public.umfrage_pruefen(new.umfrage);
    new.text := '📊 ' || (new.umfrage ->> 'frage'); -- für Vorschau, Suche und Meldungen
  end if;
  if new.erwaehnt is not null then new.erwaehnt := public.erwaehnungen_pruefen(new.chat_id, new.channel_id, new.erwaehnt); end if;
  if new.rollen_erwaehnt is not null then
    _r := public.rollen_erwaehnen(new.chat_id, new.channel_id, new.rollen_erwaehnt, new.erwaehnt);
    new.rollen_erwaehnt := (select array_agg(x::uuid) from jsonb_array_elements_text(case when jsonb_typeof(_r -> 'rollen') = 'array' then _r -> 'rollen' else '[]'::jsonb end) x);
    new.erwaehnt := (select array_agg(x::uuid) from jsonb_array_elements_text(case when jsonb_typeof(_r -> 'personen') = 'array' then _r -> 'personen' else '[]'::jsonb end) x);
  end if;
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

-- ---------------------------------------------------------
-- 4) Anzeige, Rollen speichern, vergeben und selbst wählen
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
    'rechte', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen', 'anpinnen', 'alle', 'langsam_frei', 'loeschen', 'stumm', 'entfernen', 'sprachleitung', 'spitznamen', 'protokoll', 'kanaele', 'gruppe', 'rollen']) x
                where public.group_right_of(_chat, _me, x)),
    'stumm_bis', case when _m.stumm_bis > now() and _rang < 100000 then _m.stumm_bis end,
    'mitglied_rechte', to_jsonb(public.group_mitglied_rechte(_chat)),
    'langsam', coalesce(_s.langsam, 0),
    'links_warten', coalesce(_s.links_warten, 0),
    'wortfilter', case when public.group_right_of(_chat, _me, 'gruppe') then to_jsonb(coalesce(_s.wortfilter, '{}')) end, -- wer nicht verwaltet, erfährt die Wörter nicht
    'spitznamen', (select coalesce(jsonb_object_agg(m.user_id, m.spitzname), '{}'::jsonb) from public.chat_members m where m.chat_id = _chat and m.spitzname is not null),
    'regeln', _s.regeln,
    'regeln_offen', _s.regeln is not null and _rang < 100000 and (_m.regeln_ok is null or _m.regeln_ok < _s.regeln_stand),
    'rollen', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color, 'rang', r.rang, 'rechte', to_jsonb(r.rechte), 'selbst', r.selbst, 'erwaehnbar', r.erwaehnbar, 'getrennt', r.getrennt) order by r.rang desc), '[]'::jsonb)
                 from public.group_roles r where r.chat_id = _chat),
    'mitglieder', (select coalesce(jsonb_object_agg(m.user_id, jsonb_build_object(
                      'rang', public.group_rank_of(_chat, m.user_id),
                      'stumm_bis', case when m.stumm_bis > now() then m.stumm_bis end,
                      'rollen', (select coalesce(jsonb_agg(mr.role_id), '[]'::jsonb) from public.group_member_roles mr where mr.chat_id = _chat and mr.user_id = m.user_id and (mr.bis is null or mr.bis > now())),
                      'bis', (select jsonb_object_agg(mr.role_id, mr.bis) from public.group_member_roles mr where mr.chat_id = _chat and mr.user_id = m.user_id and mr.bis > now()))), '{}'::jsonb)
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

-- Alle Werte einer Rolle in einem Aufruf. Fehlt etwas in „_werte“, bleibt es, wie es war
create or replace function public.group_rolle_speichern(_chat uuid, _id uuid, _werte jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _me     uuid := public.group_require(_chat, 'rollen', 'Du darfst hier keine Rollen verwalten.');
  _rang   integer := public.group_rank_of(_chat, _me);
  _alt    public.group_roles%rowtype;
  _name   text;
  _color  text;
  _neu    text[];
  _selbst boolean;
  _aus    uuid;
begin
  if jsonb_typeof(_werte) is distinct from 'object' then raise exception 'Diese Rolle ist ungültig.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-gruppenrollen:' || _chat::text, 0));
  if _id is not null then
    select * into _alt from public.group_roles where id = _id and chat_id = _chat;
    if _alt.id is null then raise exception 'Diese Rolle gibt es nicht mehr.'; end if;
    if _alt.rang >= _rang then raise exception 'Diese Rolle steht nicht unter deiner. Du kannst sie nicht ändern.'; end if;
  elsif (select count(*) from public.group_roles where chat_id = _chat) >= 50 then
    raise exception 'Eine Gruppe kann höchstens 50 Rollen haben.';
  end if;
  _name := btrim(coalesce(_werte ->> 'name', _alt.name, ''));
  _color := coalesce(_werte ->> 'color', _alt.color, '');
  _neu := case when jsonb_typeof(_werte -> 'rechte') = 'array' then (select coalesce(array_agg(distinct x), '{}') from jsonb_array_elements_text(_werte -> 'rechte') x) else coalesce(_alt.rechte, '{}') end;
  _selbst := coalesce((_werte ->> 'selbst')::boolean, _alt.selbst, false);
  if char_length(_name) not between 1 and 24 or _name ~ '[[:cntrl:]]' then raise exception 'Der Name der Rolle darf 1 bis 24 Zeichen haben.'; end if;
  if _color !~ '^#[0-9a-f]{6}$' then raise exception 'Diese Farbe ist nicht erlaubt.'; end if;
  if not _neu <@ array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen', 'anpinnen', 'alle', 'langsam_frei', 'loeschen', 'stumm', 'entfernen', 'sprachleitung', 'spitznamen', 'protokoll', 'kanaele', 'gruppe', 'rollen'] then raise exception 'Unbekanntes Recht.'; end if;
  if _selbst and not _neu <@ array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen'] then raise exception 'Eine Rolle zum Selbstwählen darf keine Verwaltungsrechte haben.'; end if;
  -- Niemand vergibt oder entzieht Rechte, die er selbst nicht hat
  if exists (select 1 from (select unnest(_neu) except select unnest(coalesce(_alt.rechte, '{}'))
                            union (select unnest(coalesce(_alt.rechte, '{}')) except select unnest(_neu))) d(x)
              where not public.group_right_of(_chat, _me, d.x)) then
    raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.';
  end if;
  if _id is null then
    -- neue Rollen kommen nach unten, alle anderen rücken eins hoch
    update public.group_roles set rang = rang + 1 where chat_id = _chat;
    insert into public.group_roles (chat_id, name, color, rang, rechte, selbst, erwaehnbar, getrennt)
      values (_chat, _name, _color, 1, _neu, _selbst, coalesce((_werte ->> 'erwaehnbar')::boolean, false), coalesce((_werte ->> 'getrennt')::boolean, false)) returning id into _aus;
  else
    update public.group_roles set name = _name, color = _color, rechte = _neu, selbst = _selbst, erwaehnbar = coalesce((_werte ->> 'erwaehnbar')::boolean, erwaehnbar),
      getrennt = coalesce((_werte ->> 'getrennt')::boolean, getrennt) where id = _id returning id into _aus;
  end if;
  return _aus;
end;
$$;
-- Ältere App-Fassungen kennen nur elf Rechte: Die neuen bleiben beim Speichern, wie sie waren
create or replace function public.group_role_save(_chat uuid, _id uuid, _name text, _color text, _rechte text[])
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.group_rolle_speichern(_chat, _id, jsonb_build_object('name', coalesce(_name, ''), 'color', coalesce(_color, ''), 'rechte',
    (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from (select unnest(coalesce(_rechte, '{}')) union select y from public.group_roles r, unnest(r.rechte) y
       where r.id = _id and r.chat_id = _chat and y = any (array['links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'langsam_frei', 'sprachleitung', 'spitznamen', 'protokoll'])) u(x))));
$$;

-- Vergeben, auf Wunsch auf Zeit (Stunden; leer = dauerhaft)
create or replace function public.group_rolle_vergeben(_chat uuid, _user uuid, _role uuid, _an boolean, _stunden integer default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if _stunden is not null and _stunden not in (1, 24, 168, 720) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  delete from public.group_member_roles where chat_id = _chat and user_id = _user and role_id = _role and bis <= now();
  perform public.group_member_role_set(_chat, _user, _role, _an); -- prüft Rang und Rechte
  if coalesce(_an, false) then
    update public.group_member_roles set bis = now() + make_interval(hours => _stunden) where chat_id = _chat and user_id = _user and role_id = _role;
  end if;
end;
$$;

create or replace function public.group_rolle_selbst(_chat uuid, _role uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _me uuid := auth.uid();
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.group_rank_of(_chat, _me) < 0 or not exists (select 1 from public.chat_members where chat_id = _chat and user_id = _me) then raise exception 'Du bist kein Mitglied dieser Gruppe.'; end if;
  if not exists (select 1 from public.group_roles r where r.id = _role and r.chat_id = _chat and r.selbst) then raise exception 'Diese Rolle kannst du dir nicht selbst geben.'; end if;
  if coalesce(_an, false) then
    insert into public.group_member_roles (chat_id, user_id, role_id) values (_chat, _me, _role) on conflict (chat_id, user_id, role_id) do update set bis = null;
  else
    delete from public.group_member_roles where chat_id = _chat and user_id = _me and role_id = _role;
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 5) Einstellungen, Spitznamen, übergeben, Protokoll
-- ---------------------------------------------------------
create or replace function public.group_einstellungen_speichern(_chat uuid, _werte jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me     uuid := public.group_require(_chat, 'gruppe', 'Du darfst die Einstellungen dieser Gruppe nicht ändern.');
  _alt    public.group_settings%rowtype;
  _vorher text[] := public.group_mitglied_rechte(_chat);
  _rechte text[];
  _text   text;
  _langs  integer;
  _warten integer;
  _filter text[];
begin
  if jsonb_typeof(_werte) is distinct from 'object' then raise exception 'Diese Einstellungen sind ungültig.'; end if;
  select * into _alt from public.group_settings where chat_id = _chat;
  _rechte := case when jsonb_typeof(_werte -> 'mitglied_rechte') = 'array' then (select coalesce(array_agg(distinct x), '{}') from jsonb_array_elements_text(_werte -> 'mitglied_rechte') x) else _vorher end;
  _langs := coalesce((_werte ->> 'langsam')::integer, _alt.langsam, 0);
  _warten := coalesce((_werte ->> 'links_warten')::integer, _alt.links_warten, 0);
  _text := case when _werte ? 'regeln' then nullif(btrim(coalesce(_werte ->> 'regeln', '')), '') else _alt.regeln end;
  _filter := case when jsonb_typeof(_werte -> 'wortfilter') = 'array'
                  then (select coalesce(array_agg(distinct w), '{}') from (select lower(btrim(regexp_replace(x, '[[:space:]]+', ' ', 'g'))) as w from jsonb_array_elements_text(_werte -> 'wortfilter') x) y where w <> '')
                  else coalesce(_alt.wortfilter, '{}') end;
  if not _rechte <@ array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname', 'einladen'] then raise exception 'Dieses Recht gibt es nur mit einer Rolle.'; end if;
  if _langs not in (0, 5, 10, 30, 60, 300, 900, 3600) or _warten not in (0, 1, 24, 72, 168) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if char_length(_text) > 2000 then raise exception 'Die Regeln dürfen höchstens 2.000 Zeichen haben.'; end if;
  if cardinality(_filter) > 200 then raise exception 'Höchstens 200 gesperrte Wörter.'; end if;
  if exists (select 1 from unnest(_filter) w where char_length(rtrim(w, '*')) not between 2 and 40 or w ~ '[[:cntrl:]]') then raise exception 'Gesperrte Wörter haben 2 bis 40 Zeichen.'; end if;
  if exists (select 1 from unnest(_rechte) x where not (x = any (_vorher)) and not public.group_right_of(_chat, _me, x)) then
    raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.';
  end if;
  insert into public.group_settings as s (chat_id, mitglied_rechte, langsam, regeln, regeln_stand, wortfilter, links_warten)
    values (_chat, _rechte, _langs, _text, case when _text is not null then now() end, _filter, _warten)
    on conflict (chat_id) do update set mitglied_rechte = excluded.mitglied_rechte, langsam = excluded.langsam, regeln = excluded.regeln, wortfilter = excluded.wortfilter, links_warten = excluded.links_warten,
      regeln_stand = case when excluded.regeln is null then null when excluded.regeln is distinct from s.regeln then now() else s.regeln_stand end;
end;
$$;
create or replace function public.group_settings_save(_chat uuid, _mitglied_rechte text[], _langsam integer, _regeln text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.group_einstellungen_speichern(_chat, jsonb_build_object('langsam', coalesce(_langsam, -1), 'regeln', _regeln, 'mitglied_rechte',
    (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from (select unnest(coalesce(_mitglied_rechte, '{}')) union select y from unnest(public.group_mitglied_rechte(_chat)) y
       where y = any (array['links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname'])) u(x))));
$$;

-- Spitzname in dieser Gruppe; leer = wieder der echte Name
create or replace function public.group_spitzname(_chat uuid, _user uuid, _name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _neu text := nullif(btrim(regexp_replace(regexp_replace(coalesce(_name, ''), '[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD[:cntrl:]]', '', 'g'), '[[:space:]]+', ' ', 'g')), '');
begin
  if _user = _me then _me := public.group_require(_chat, 'spitzname', 'In dieser Gruppe kannst du deinen Namen nicht ändern.');
  else
    _me := public.group_require(_chat, 'spitznamen', 'Du darfst hier keine Spitznamen vergeben.');
    if public.group_rank_of(_chat, _user) >= public.group_rank_of(_chat, _me) then raise exception 'Diese Person steht nicht unter dir.'; end if;
  end if;
  if not exists (select 1 from public.chat_members where chat_id = _chat and user_id = _user) then raise exception 'Diese Person ist kein Mitglied der Gruppe.'; end if;
  if _neu is not null then
    if char_length(_neu) not between 2 and 32 then raise exception 'Ein Spitzname hat 2 bis 32 Zeichen.'; end if;
    if public.gsra_name_problem(_neu) is not null then raise exception 'Dieser Spitzname ist nicht erlaubt.'; end if;
    perform public.group_inhalt_check(_chat, _neu);
    -- Niemand gibt sich als jemand anderes aus
    if exists (select 1 from public.chat_members m left join public.profiles p on p.id = m.user_id
                where m.chat_id = _chat and m.user_id <> _user and lower(_neu) in (lower(p.username), lower(m.spitzname))) then
      raise exception 'So heißt in dieser Gruppe schon jemand.';
    end if;
  end if;
  update public.chat_members set spitzname = _neu where chat_id = _chat and user_id = _user and spitzname is distinct from _neu;
  if found and _user <> _me then perform public.group_log_add(_chat, 'spitzname', _user, jsonb_build_object('name', _neu)); end if;
  return _neu;
end;
$$;

-- Der Gründer überlässt die Gruppe einem Mitglied und bleibt selbst Gruppenadmin
create or replace function public.group_uebergeben(_chat uuid, _user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _me uuid := auth.uid();
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  perform 1 from public.chats c where c.id = _chat and c.title is not null and c.user1_id = _me and c.user2_id = _me and c.title <> 'GSRA Official / Community Forum' for update;
  if not found then raise exception 'Nur wer die Gruppe gegründet hat, kann sie übergeben.'; end if;
  if _user is null or _user = _me or not exists (select 1 from public.chat_members where chat_id = _chat and user_id = _user) then raise exception 'Diese Person ist kein Mitglied der Gruppe.'; end if;
  if exists (select 1 from public.user_bans b where b.user_id = _user and b.lifted_at is null and (b.banned_until is null or b.banned_until > now())) then raise exception 'Dieses Konto ist gesperrt.'; end if;
  update public.chats set user1_id = _user, user2_id = _user where id = _chat;
  update public.chat_members set role = 'admin' where chat_id = _chat and user_id = _user;
  insert into public.chat_members (chat_id, user_id, role) values (_chat, _me, 'admin') on conflict (chat_id, user_id) do update set role = 'admin';
  perform public.group_log_add(_chat, 'uebergeben', _user, '{}'::jsonb);
end;
$$;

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
  if not exists (select 1 from unnest(array['protokoll', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen', 'kanaele']) x where public.group_right_of(_chat, auth.uid(), x)) then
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

create or replace function public.group_log_einstellungen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _alt_rechte  text[] := array['schreiben', 'dateien', 'links', 'reagieren', 'umfragen', 'sprechen', 'video', 'spitzname'];
  _alt_langsam integer := 0;
  _alt_regeln  text;
begin
  if tg_op = 'UPDATE' then _alt_rechte := old.mitglied_rechte; _alt_langsam := old.langsam; _alt_regeln := old.regeln; end if;
  if new.mitglied_rechte @> _alt_rechte and new.mitglied_rechte <@ _alt_rechte and new.langsam = _alt_langsam and new.regeln is not distinct from _alt_regeln
     and (tg_op = 'INSERT' or (new.wortfilter = old.wortfilter and new.links_warten = old.links_warten)) then return null; end if;
  perform public.group_log_add(new.chat_id, 'einstellungen', null, jsonb_build_object(
    'dazu', (select jsonb_agg(x) from (select unnest(new.mitglied_rechte) except select unnest(_alt_rechte)) d(x)),
    'weg', (select jsonb_agg(x) from (select unnest(_alt_rechte) except select unnest(new.mitglied_rechte)) d(x)),
    'schutz', case when tg_op = 'UPDATE' then case when new.wortfilter <> old.wortfilter or new.links_warten <> old.links_warten then true end when cardinality(new.wortfilter) > 0 or new.links_warten > 0 then true end,
    'langsam', case when new.langsam <> _alt_langsam then new.langsam end,
    'regeln', case when new.regeln is distinct from _alt_regeln then case when new.regeln is null then 'weg' when _alt_regeln is null then 'neu' else 'geaendert' end end));
  return null;
end;
$$;

-- ---------------------------------------------------------
-- 6) Anrufe: sprechen und Kamera nach Recht, im Anruf stummschalten
-- ---------------------------------------------------------
create or replace function public.anruf_zugang(_chat uuid, _channel uuid, _user uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _c     public.chats%rowtype;
  _stufe integer;
  _stumm boolean;
begin
  if _user is null or _chat is null then return 'nein'; end if;
  if exists (select 1 from public.user_bans b where b.user_id = _user and b.lifted_at is null and (b.banned_until is null or b.banned_until > now())) then return 'nein'; end if;
  select * into _c from public.chats where id = _chat;
  if _c.id is null then return 'nein'; end if;
  if _c.title is null or _c.user1_id is distinct from _c.user2_id then
    if _channel is not null or _user not in (_c.user1_id, _c.user2_id) then return 'nein'; end if;
    if exists (select 1 from public.user_blocks b where (b.blocker_id, b.blocked_id) in ((_c.user1_id, _c.user2_id), (_c.user2_id, _c.user1_id))) then return 'nein'; end if;
    return 'sprechen';
  end if;
  if public.group_rank_of(_chat, _user) < 0 then return 'nein'; end if; -- kein Mitglied oder das offizielle Forum
  if coalesce(_c.is_public, false) and public.gsra_wert('anruf_relay', 0) < 1 then return 'nein'; end if;
  _stumm := public.group_rank_of(_chat, _user) < 100000
            and exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = _user and m.stumm_bis > now());
  if _channel is null then
    return case when not _stumm and public.group_right_of(_chat, _user, 'schreiben') and public.group_right_of(_chat, _user, 'sprechen') then 'sprechen' else 'hoeren' end;
  end if;
  if not exists (select 1 from public.group_channels k where k.id = _channel and k.chat_id = _chat and k.art = 'sprache') then return 'nein'; end if;
  _stufe := public.channel_stufe(_channel, _user);
  return case when _stufe < 1 then 'nein' when _stufe >= 2 and not _stumm and public.group_right_of(_chat, _user, 'sprechen') then 'sprechen' else 'hoeren' end;
end;
$$;

create or replace function public.anruf_liste(_anruf uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.user_id, 'name', coalesce(p.username, 'Fahrer'), 'avatar', p.avatar_url, 'sitzung', t.sitzung, 'seit', t.seit,
                                               'ton', t.ton, 'bild', t.bild, 'schirm', t.schirm, 'spricht', public.anruf_zugang(a.chat_id, a.channel_id, t.user_id) = 'sprechen' and not t.zwang_stumm, 'zwang', t.zwang_stumm,
                                               'kamera', public.group_rank_of(a.chat_id, t.user_id) < 0 or public.group_right_of(a.chat_id, t.user_id, 'video'))
                            order by t.seit, t.user_id), '[]'::jsonb)
    from public.anrufe a join public.anruf_teilnehmer t on t.anruf_id = a.id left join public.profiles p on p.id = t.user_id
   where a.id = _anruf and a.ended_at is null and t.dabei and t.zuletzt > now() - interval '90 seconds';
$$;

create or replace function public.anruf_beitreten(_chat uuid, _channel uuid, _video boolean, _sitzung uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me     uuid := auth.uid();
  _c      public.chats%rowtype;
  _a      public.anrufe%rowtype;
  _alt    uuid;
  _wer    uuid;
  _zugang text;
  _direkt boolean;
  _anderer uuid;
  _neu    boolean := false;
  _dabei  integer;
  _max    integer := greatest(2, least(25, public.gsra_wert('anruf_personen', 8)::integer));
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _sitzung is null then raise exception 'Dieser Anruf ist ungültig.'; end if;
  _zugang := public.anruf_zugang(_chat, _channel, _me);
  select * into _c from public.chats where id = _chat;
  if _zugang = 'nein' then
    if _c.id is not null and coalesce(_c.is_public, false) and public.group_rank_of(_chat, _me) >= 0 then raise exception 'Anrufe gibt es zurzeit nur in privaten Gruppen.'; end if;
    raise exception 'Hier kannst du nicht anrufen.';
  end if;
  _direkt := _c.title is null or _c.user1_id is distinct from _c.user2_id;
  perform pg_advisory_xact_lock(hashtextextended('gsra-anruf:' || coalesce(_channel, _chat)::text, 0)); -- zwei rufen gleichzeitig an: ein Anruf

  select * into _a from public.anrufe where chat_id = _chat and channel_id is not distinct from _channel and ended_at is null;
  if _a.id is not null then
    perform public.anruf_pruefen(_a.id);
    select * into _a from public.anrufe where id = _a.id and ended_at is null;
  end if;

  if _a.id is null then
    if _channel is null then
      if _zugang <> 'sprechen' then raise exception 'In dieser Gruppe kannst du gerade keinen Anruf starten.'; end if;
      if _direkt then
        _anderer := case when _c.user1_id = _me then _c.user2_id else _c.user1_id end;
        if not exists (select 1 from public.friendships f where f.status = 'accepted' and (f.user_id, f.friend_id) in ((_me, _anderer), (_anderer, _me)))
           and not (exists (select 1 from public.messages m where m.chat_id = _chat and m.sender_id = _me)
                    and exists (select 1 from public.messages m where m.chat_id = _chat and m.sender_id = _anderer)) then
          raise exception 'Anrufen geht, sobald ihr befreundet seid oder beide in diesem Chat geschrieben habt.';
        end if;
      end if;
      if (select count(*) from public.anrufe where starter = _me and channel_id is null and started_at > now() - interval '1 hour') >= 30
         or (select count(*) from public.anrufe where starter = _me and chat_id = _chat and channel_id is null and angenommen_am is null and started_at > now() - interval '5 minutes') >= 3 then
        raise exception 'Du hast es gerade mehrmals versucht. Bitte warte ein paar Minuten.';
      end if;
    end if;
    insert into public.anrufe (chat_id, channel_id, video, starter) values (_chat, _channel, coalesce(_video, false), _me) returning * into _a;
    _neu := true;
  end if;

  if exists (select 1 from public.anruf_teilnehmer where anruf_id = _a.id and user_id = _me and raus_bis > now()) then
    raise exception 'Du wurdest aus diesem Raum entfernt. Bitte versuche es später noch einmal.';
  end if;
  select count(*) into _dabei from public.anruf_teilnehmer where anruf_id = _a.id and dabei and user_id <> _me;
  if _dabei >= _max then raise exception 'Hier ist gerade alles voll (höchstens % Personen).', _max; end if;

  -- Nur ein Anruf gleichzeitig
  for _alt in select t.anruf_id from public.anruf_teilnehmer t where t.user_id = _me and t.dabei and t.anruf_id <> _a.id loop
    update public.anruf_teilnehmer set dabei = false where anruf_id = _alt and user_id = _me;
    perform public.anruf_senden(_me, jsonb_build_object('art', 'abgeloest', 'anruf', _alt, 'sitzung', _sitzung));
    perform public.anruf_pruefen(_alt);
    perform public.anruf_melden(_alt);
  end loop;
  -- Dasselbe Konto auf einem anderen Gerät: Das alte Gerät legt auf
  if exists (select 1 from public.anruf_teilnehmer where anruf_id = _a.id and user_id = _me and dabei and sitzung <> _sitzung) then
    perform public.anruf_senden(_me, jsonb_build_object('art', 'abgeloest', 'anruf', _a.id, 'sitzung', _sitzung));
  end if;
  insert into public.anruf_teilnehmer (anruf_id, user_id, sitzung, bild) values (_a.id, _me, _sitzung, false)
    on conflict (anruf_id, user_id) do update set sitzung = excluded.sitzung, seit = now(), zuletzt = now(), dabei = true, ton = true, bild = false, schirm = false;
  update public.anrufe set personen = (select count(*) from public.anruf_teilnehmer where anruf_id = _a.id),
                           angenommen_am = case when angenommen_am is null and _dabei > 0 then now() else angenommen_am end where id = _a.id;

  if _neu and _channel is null then
    insert into public.messages (chat_id, sender_id, text, anruf)
      values (_chat, _me, case when _a.video then '📹 Videoanruf' else '📞 Sprachanruf' end, jsonb_build_object('id', _a.id, 'video', _a.video));
    for _wer in select public.anruf_klingelziele(_chat, _me) loop
      perform public.anruf_senden(_wer, jsonb_build_object('art', 'klingelt', 'anruf', _a.id, 'chat', _chat, 'video', _a.video, 'von', _me,
        'name', (select coalesce(p.username, 'Fahrer') from public.profiles p where p.id = _me), 'avatar', (select p.avatar_url from public.profiles p where p.id = _me),
        'gruppe', case when _direkt then null else _c.title end));
    end loop;
  else
    perform public.anruf_melden(_a.id, _me);
    if _channel is null then perform public.anruf_senden(_me, jsonb_build_object('art', 'still', 'anruf', _a.id)); end if; -- eigene andere Geräte: nicht mehr klingeln
  end if;
  return jsonb_build_object('id', _a.id, 'neu', _neu, 'video', _a.video, 'seit', coalesce((select x.angenommen_am from public.anrufe x where x.id = _a.id), _a.started_at),
                            'spricht', _zugang = 'sprechen' and not exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _a.id and t.user_id = _me and t.zwang_stumm), 'kamera', public.group_darf(_chat, 'video'), 'liste', public.anruf_liste(_a.id), 'relay', public.gsra_wert('anruf_relay', 0) >= 1,
                            'verbergen', coalesce(_c.is_public, false), 'stufe', public.plan_of(_me));
end;
$$;

create or replace function public.anruf_puls(_anruf uuid, _sitzung uuid, _ton boolean, _bild boolean, _schirm boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _a     public.anrufe%rowtype;
  _t     public.anruf_teilnehmer%rowtype;
  _vorher integer;
begin
  if _me is null then return null; end if;
  select * into _a from public.anrufe where id = _anruf and ended_at is null;
  select * into _t from public.anruf_teilnehmer where anruf_id = _anruf and user_id = _me and dabei and sitzung = _sitzung for update;
  if _a.id is null or _t.user_id is null then return null; end if;
  if public.is_banned() or public.anruf_zugang(_a.chat_id, _a.channel_id, _me) = 'nein' then -- inzwischen gesperrt, blockiert oder nicht mehr Mitglied
    perform public.anruf_verlassen(_anruf, _sitzung);
    return null;
  end if;
  if (_bild or _schirm) and not public.group_darf(_a.chat_id, 'video') then _bild := false; _schirm := false; end if;
  update public.anruf_teilnehmer set zuletzt = now(), ton = coalesce(_ton, false), bild = coalesce(_bild, false), schirm = coalesce(_schirm, false)
   where anruf_id = _anruf and user_id = _me;
  select count(*) into _vorher from public.anruf_teilnehmer where anruf_id = _anruf and dabei;
  perform public.anruf_pruefen(_anruf);
  if not exists (select 1 from public.anrufe where id = _anruf and ended_at is null) then return null; end if;
  if (_t.ton, _t.bild, _t.schirm) is distinct from (coalesce(_ton, false), coalesce(_bild, false), coalesce(_schirm, false))
     or _vorher <> (select count(*) from public.anruf_teilnehmer where anruf_id = _anruf and dabei) then
    perform public.anruf_melden(_anruf, _me);
  end if;
  return public.anruf_liste(_anruf);
end;
$$;

create or replace function public.anruf_entfernen(_anruf uuid, _user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _a  public.anrufe%rowtype;
begin
  select * into _a from public.anrufe where id = _anruf and ended_at is null;
  if _a.id is null then raise exception 'Dieser Anruf ist schon zu Ende.'; end if;
  _me := public.group_require(_a.chat_id, 'sprachleitung', 'Du darfst hier niemanden entfernen.');
  if public.anruf_zugang(_a.chat_id, _a.channel_id, _me) = 'nein' then raise exception 'Du darfst hier niemanden entfernen.'; end if;
  if public.group_rank_of(_a.chat_id, _user) >= public.group_rank_of(_a.chat_id, _me) then raise exception 'Diese Person steht nicht unter dir.'; end if;
  update public.anruf_teilnehmer set dabei = false, raus_bis = now() + interval '10 minutes' where anruf_id = _anruf and user_id = _user and dabei;
  if not found then raise exception 'Diese Person ist nicht mehr im Anruf.'; end if;
  perform public.anruf_senden(_user, jsonb_build_object('art', 'entfernt', 'anruf', _anruf));
  perform public.group_log_add(_a.chat_id, 'anruf_entfernt', _user, '{}'::jsonb);
  perform public.anruf_pruefen(_anruf);
  perform public.anruf_melden(_anruf);
end;
$$;

-- Im Anruf stummschalten: Die anderen spielen den Ton dieser Person nicht mehr ab, sie selbst bekommt Bescheid
create or replace function public.anruf_stumm(_anruf uuid, _user uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _a  public.anrufe%rowtype;
begin
  select * into _a from public.anrufe where id = _anruf and ended_at is null;
  if _a.id is null then raise exception 'Dieser Anruf ist schon zu Ende.'; end if;
  _me := public.group_require(_a.chat_id, 'sprachleitung', 'Du darfst hier niemanden stummschalten.');
  if public.anruf_zugang(_a.chat_id, _a.channel_id, _me) = 'nein' then raise exception 'Du darfst hier niemanden stummschalten.'; end if;
  if public.group_rank_of(_a.chat_id, _user) >= public.group_rank_of(_a.chat_id, _me) then raise exception 'Diese Person steht nicht unter dir.'; end if;
  update public.anruf_teilnehmer set zwang_stumm = coalesce(_an, false) where anruf_id = _anruf and user_id = _user and dabei;
  if not found then raise exception 'Diese Person ist nicht mehr im Anruf.'; end if;
  perform public.anruf_senden(_user, jsonb_build_object('art', 'zwang', 'anruf', _anruf, 'an', coalesce(_an, false)));
  perform public.group_log_add(_a.chat_id, case when _an then 'anruf_stumm' else 'anruf_stumm_weg' end, _user, '{}'::jsonb);
  perform public.anruf_melden(_anruf);
end;
$$;

-- ---------------------------------------------------------
-- 7) Abgelaufene Rollen wegräumen, Rechte an den Funktionen
-- ---------------------------------------------------------
create or replace function public.gruppen_aufraeumen()
returns integer
language sql
security definer
set search_path = public
as $$
  with weg as (delete from public.group_member_roles where bis <= now() returning 1) select count(*)::integer from weg;
$$;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
      'group_mitglied_rechte', 'group_darf', 'group_inhalt_check', 'rollen_erwaehnen', 'group_rolle_speichern', 'group_role_save', 'group_rolle_vergeben', 'group_rolle_selbst', 'group_einstellungen_speichern',
      'group_settings_save', 'group_spitzname', 'group_uebergeben', 'anruf_stumm', 'gruppen_aufraeumen', 'group_rank_of', 'group_right_of', 'channel_stufe', 'anruf_zugang', 'anruf_liste') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    -- group_darf, group_inhalt_check und rollen_erwaehnen fragen nur nach sich selbst; die Prüfungen an den Nachrichten brauchen sie
    if f.proname in ('group_darf', 'group_inhalt_check', 'rollen_erwaehnen', 'group_rolle_speichern', 'group_role_save', 'group_rolle_vergeben', 'group_rolle_selbst', 'group_einstellungen_speichern',
                     'group_settings_save', 'group_spitzname', 'group_uebergeben', 'anruf_stumm') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'gsra-gruppen-aufraeumen') then perform cron.unschedule('gsra-gruppen-aufraeumen'); end if;
    perform cron.schedule('gsra-gruppen-aufraeumen', '23 * * * *', 'select public.gruppen_aufraeumen()');
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Rollen und Rechte 091' as pruefung,
       case when (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('group_rolle_speichern', 'group_rolle_vergeben', 'group_rolle_selbst', 'group_einstellungen_speichern', 'group_spitzname', 'group_uebergeben', 'anruf_stumm')) = 7
             and has_function_privilege('authenticated', 'public.group_rolle_speichern(uuid, uuid, jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.group_rolle_speichern(uuid, uuid, jsonb)', 'execute')
             and not has_function_privilege('authenticated', 'public.group_right_of(uuid, uuid, text)', 'execute')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Bestehende Gruppen behalten ihre Rechte', case when not exists (select 1 from public.group_settings where not 'reagieren' = any (mitglied_rechte) and wortfilter = '{}' and links_warten = 0 and regeln_stand is null and langsam = 0 and cardinality(mitglied_rechte) = 0) then 'ja' else 'bitte prüfen' end;
