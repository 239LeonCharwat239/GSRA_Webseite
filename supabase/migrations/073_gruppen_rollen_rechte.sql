-- =========================================================
-- GSRA – 073: Rollen und Rechte in Gruppen und Foren (Wunsch 23.12.: „nicht nur Administratoren, sondern auch andere
-- Mitglieder, die dann unterschiedliche Berechtigungen haben“)
-- =========================================================
-- Bisher gab es nur „Gruppenadmin“ und „Mitglied“. Neu:
--  * Eigene Rollen je Gruppe oder Forum mit Name, Farbe, Rang und einzeln schaltbaren Rechten. Eine Person kann mehrere haben.
--  * Rechte für alle Mitglieder (zum Beispiel „nur lesen“), Langsam-Modus und Regeln, die man vor dem ersten Beitrag bestätigt.
--  * Mitglieder stummschalten (auf Zeit) und sperren (kommen nicht wieder herein).
--
-- Rechte: schreiben, dateien, einladen, loeschen (Nachrichten anderer), stumm, entfernen (auch sperren),
--         gruppe (Name, Bild, Beschreibung, Einstellungen), rollen (Rollen anlegen und vergeben)
-- Rangfolge: Gründer > Gruppenadmins > Rollen nach Rang > Mitglieder ohne Rolle. Handeln darf man nur gegenüber
-- Personen und Rollen UNTER dem eigenen Rang, und niemand kann Rechte vergeben, die er selbst nicht hat.
--
-- Nebenbei geschlossen (Fund 23.12.):
--  * Ein ernannter Gruppenadmin konnte sich direkt über die Datenbank zum Gründer machen (user1_id war änderbar).
--  * Eine Gruppe ließ sich genauso nennen wie das offizielle Forum und tauchte dann bei allen als offizieller Kanal auf.
-- Voraussetzung: 072. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – lesen und schreiben nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.group_roles (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 24 and name !~ '[[:cntrl:]]'),
  color      text not null default '#8aa0b8' check (color ~ '^#[0-9a-f]{6}$'),
  rang       integer not null check (rang between 1 and 1000),
  rechte     text[] not null default '{}'
             check (rechte <@ array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen']::text[]),
  created_at timestamptz not null default now()
);
create index if not exists group_roles_chat_idx on public.group_roles (chat_id, rang desc);

create table if not exists public.group_member_roles (
  chat_id  uuid not null,
  user_id  uuid not null,
  role_id  uuid not null references public.group_roles(id) on delete cascade,
  primary key (chat_id, user_id, role_id),
  foreign key (chat_id, user_id) references public.chat_members(chat_id, user_id) on delete cascade
);
create index if not exists group_member_roles_role_idx on public.group_member_roles (role_id);

create table if not exists public.group_settings (
  chat_id         uuid primary key references public.chats(id) on delete cascade,
  mitglied_rechte text[] not null default array['schreiben', 'dateien']
                  check (mitglied_rechte <@ array['schreiben', 'dateien', 'einladen']::text[]),
  langsam         integer not null default 0 check (langsam in (0, 5, 10, 30, 60, 300, 900, 3600)),
  regeln          text check (regeln is null or char_length(regeln) between 1 and 2000),
  regeln_stand    timestamptz
);

create table if not exists public.group_bans (
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);

alter table public.chat_members add column if not exists stumm_bis timestamptz;
alter table public.chat_members add column if not exists regeln_ok timestamptz;

alter table public.group_roles enable row level security;
alter table public.group_member_roles enable row level security;
alter table public.group_settings enable row level security;
alter table public.group_bans enable row level security;
revoke all on public.group_roles, public.group_member_roles, public.group_settings, public.group_bans from public, anon, authenticated;

-- ---------------------------------------------------------
-- 2) Rang und Rechte (intern; „group_right“ fragt nur nach sich selbst)
-- ---------------------------------------------------------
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
                 where mr.chat_id = _chat and mr.user_id = _user), 0)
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
    when _recht in ('schreiben', 'dateien')
         and exists (select 1 from public.chat_members m where m.chat_id = _chat and m.user_id = _user and m.stumm_bis > now()) then false
    else _recht = any (coalesce((select s.mitglied_rechte from public.group_settings s where s.chat_id = _chat), array['schreiben', 'dateien']))
      or exists (select 1 from public.group_member_roles mr join public.group_roles g on g.id = mr.role_id
                  where mr.chat_id = _chat and mr.user_id = _user and _recht = any (g.rechte))
  end
  from (select public.group_rank_of(_chat, _user) as rang) r;
$$;

create or replace function public.group_right(_chat uuid, _recht text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and public.group_right_of(_chat, auth.uid(), _recht);
$$;
revoke execute on function public.group_rank_of(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.group_right_of(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.group_right(uuid, text) from public, anon;
grant execute on function public.group_right(uuid, text) to authenticated;

-- Gemeinsame Prüfung am Anfang jeder Verwaltungs-Funktion
create or replace function public.group_require(_chat uuid, _recht text, _text text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.group_right_of(_chat, auth.uid(), _recht) then raise exception '%', _text; end if;
  return auth.uid();
end;
$$;
revoke execute on function public.group_require(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------
-- 3) Alles für die Anzeige in einem Aufruf (nur Mitglieder)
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
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  _rang := public.group_rank_of(_chat, _me);
  if _rang < 0 then raise exception 'Diese Gruppe gibt es nicht.'; end if;
  select * into _s from public.group_settings where chat_id = _chat;
  select * into _m from public.chat_members where chat_id = _chat and user_id = _me;
  return jsonb_build_object(
    'rang', _rang,
    'rechte', (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen']) x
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
                     from public.group_bans b left join public.profiles p on p.id = b.user_id where b.chat_id = _chat) end);
end;
$$;

-- ---------------------------------------------------------
-- 4) Rollen anlegen, ändern, verschieben, löschen, vergeben
-- ---------------------------------------------------------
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
  if not _neu <@ array['schreiben', 'dateien', 'einladen', 'loeschen', 'stumm', 'entfernen', 'gruppe', 'rollen'] then raise exception 'Unbekanntes Recht.'; end if;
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

create or replace function public.group_role_move(_chat uuid, _id uuid, _hoch boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := public.group_require(_chat, 'rollen', 'Du darfst hier keine Rollen verwalten.');
  _rang integer := public.group_rank_of(_chat, _me);
  _a    public.group_roles%rowtype;
  _b    public.group_roles%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('gsra-gruppenrollen:' || _chat::text, 0));
  select * into _a from public.group_roles where id = _id and chat_id = _chat;
  if _a.id is null then raise exception 'Diese Rolle gibt es nicht mehr.'; end if;
  if _hoch then
    select * into _b from public.group_roles where chat_id = _chat and rang > _a.rang order by rang limit 1;
  else
    select * into _b from public.group_roles where chat_id = _chat and rang < _a.rang order by rang desc limit 1;
  end if;
  if _b.id is null then return; end if;
  if greatest(_a.rang, _b.rang) >= _rang then raise exception 'Diese Rolle steht nicht unter deiner. Du kannst sie nicht verschieben.'; end if;
  update public.group_roles set rang = case when id = _a.id then _b.rang else _a.rang end where id in (_a.id, _b.id);
end;
$$;

create or replace function public.group_role_delete(_chat uuid, _id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := public.group_require(_chat, 'rollen', 'Du darfst hier keine Rollen verwalten.');
  _r  public.group_roles%rowtype;
begin
  select * into _r from public.group_roles where id = _id and chat_id = _chat;
  if _r.id is null then raise exception 'Diese Rolle gibt es nicht mehr.'; end if;
  if _r.rang >= public.group_rank_of(_chat, _me) then raise exception 'Diese Rolle steht nicht unter deiner. Du kannst sie nicht löschen.'; end if;
  if exists (select 1 from unnest(_r.rechte) x where not public.group_right_of(_chat, _me, x)) then raise exception 'Diese Rolle hat Rechte, die du selbst nicht hast.'; end if;
  delete from public.group_roles where id = _id;
end;
$$;

create or replace function public.group_member_role_set(_chat uuid, _user uuid, _role uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me   uuid := public.group_require(_chat, 'rollen', 'Du darfst hier keine Rollen vergeben.');
  _rang integer := public.group_rank_of(_chat, _me);
  _r    public.group_roles%rowtype;
begin
  select * into _r from public.group_roles where id = _role and chat_id = _chat;
  if _r.id is null then raise exception 'Diese Rolle gibt es nicht mehr.'; end if;
  if _r.rang >= _rang then raise exception 'Diese Rolle steht nicht unter deiner. Du kannst sie nicht vergeben.'; end if;
  if exists (select 1 from unnest(_r.rechte) x where not public.group_right_of(_chat, _me, x)) then raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.'; end if;
  if not exists (select 1 from public.chat_members where chat_id = _chat and user_id = _user) then raise exception 'Diese Person ist kein Mitglied der Gruppe.'; end if;
  if _user <> _me and public.group_rank_of(_chat, _user) >= _rang then raise exception 'Diese Person steht nicht unter dir.'; end if;
  if coalesce(_an, false) then
    insert into public.group_member_roles (chat_id, user_id, role_id) values (_chat, _user, _role) on conflict do nothing;
  else
    delete from public.group_member_roles where chat_id = _chat and user_id = _user and role_id = _role;
  end if;
end;
$$;

-- ---------------------------------------------------------
-- 5) Stummschalten, sperren, Einstellungen, Regeln bestätigen
-- ---------------------------------------------------------
create or replace function public.group_member_mute(_chat uuid, _user uuid, _minuten integer)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := public.group_require(_chat, 'stumm', 'Du darfst hier niemanden stummschalten.');
  _bis timestamptz;
begin
  if _minuten is null or _minuten not in (0, 5, 60, 1440, 10080, 40320) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if not exists (select 1 from public.chat_members where chat_id = _chat and user_id = _user) then raise exception 'Diese Person ist kein Mitglied der Gruppe.'; end if;
  if public.group_rank_of(_chat, _user) >= public.group_rank_of(_chat, _me) then raise exception 'Diese Person steht nicht unter dir.'; end if;
  _bis := case when _minuten = 0 then null else now() + make_interval(mins => _minuten) end;
  update public.chat_members set stumm_bis = _bis where chat_id = _chat and user_id = _user;
  return _bis;
end;
$$;

-- Mitglied entfernen (Recht „entfernen“, nur unter dem eigenen Rang) bzw. Gruppe verlassen
create or replace function public.remove_group_member(_chat_id uuid, _user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _founder uuid;
  _actor   text;
  _target  text;
begin
  if auth.uid() is null then
    raise exception 'Bitte melde dich an.';
  end if;
  select user1_id into _founder from public.chats
  where id = _chat_id and title is not null and user1_id = user2_id;
  if _founder is null then
    raise exception 'Gruppe nicht gefunden.';
  end if;
  if _user_id = _founder then
    raise exception 'Wer die Gruppe gegründet hat, kann sie nicht verlassen, aber löschen.';
  end if;
  if _user_id <> auth.uid() then
    perform public.group_require(_chat_id, 'entfernen', 'Du darfst hier keine Mitglieder entfernen.');
    if public.group_rank_of(_chat_id, _user_id) >= public.group_rank_of(_chat_id, auth.uid()) then
      raise exception 'Diese Person steht nicht unter dir.';
    end if;
  end if;

  delete from public.chat_members where chat_id = _chat_id and user_id = _user_id;

  if found then
    select username into _actor from public.profiles where id = auth.uid();
    if _user_id = auth.uid() then
      insert into public.messages (chat_id, sender_id, text)
      values (_chat_id, auth.uid(), coalesce(_actor, 'Fahrer') || ' hat die Gruppe verlassen.');
    else
      select username into _target from public.profiles where id = _user_id;
      insert into public.messages (chat_id, sender_id, text)
      values (_chat_id, auth.uid(), coalesce(_actor, 'Fahrer') || ' hat ' || coalesce(_target, 'Fahrer') || ' aus der Gruppe entfernt.');
    end if;
  end if;
end;
$$;

create or replace function public.group_member_ban(_chat uuid, _user uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := public.group_require(_chat, 'entfernen', 'Du darfst hier niemanden sperren.');
begin
  if not coalesce(_an, false) then
    delete from public.group_bans where chat_id = _chat and user_id = _user;
    return;
  end if;
  if _user = _me then raise exception 'Dich selbst kannst du nicht sperren.'; end if;
  if not exists (select 1 from public.profiles where id = _user) then raise exception 'Nutzer nicht gefunden.'; end if;
  if public.group_rank_of(_chat, _user) >= public.group_rank_of(_chat, _me) then raise exception 'Diese Person steht nicht unter dir.'; end if;
  if (select count(*) from public.group_bans where chat_id = _chat) >= 5000 then raise exception 'Die Sperrliste ist voll.'; end if;
  if exists (select 1 from public.chat_members where chat_id = _chat and user_id = _user) then
    perform public.remove_group_member(_chat, _user);
  end if;
  insert into public.group_bans (chat_id, user_id, created_by) values (_chat, _user, _me) on conflict do nothing;
end;
$$;

create or replace function public.group_settings_save(_chat uuid, _mitglied_rechte text[], _langsam integer, _regeln text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me     uuid := public.group_require(_chat, 'gruppe', 'Du darfst die Einstellungen dieser Gruppe nicht ändern.');
  _alt    public.group_settings%rowtype;
  _rechte text[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(_mitglied_rechte, '{}')) x);
  _text   text := nullif(btrim(coalesce(_regeln, '')), '');
begin
  if not _rechte <@ array['schreiben', 'dateien', 'einladen'] then raise exception 'Dieses Recht gibt es nur mit einer Rolle.'; end if;
  if _langsam is null or _langsam not in (0, 5, 10, 30, 60, 300, 900, 3600) then raise exception 'Bitte wähle eine der angebotenen Zeiten.'; end if;
  if char_length(_text) > 2000 then raise exception 'Die Regeln dürfen höchstens 2.000 Zeichen haben.'; end if;
  select * into _alt from public.group_settings where chat_id = _chat;
  if exists (select 1 from unnest(_rechte) x
              where not (x = any (coalesce(_alt.mitglied_rechte, array['schreiben', 'dateien']))) and not public.group_right_of(_chat, _me, x)) then
    raise exception 'Du kannst nur Rechte vergeben, die du selbst hast.';
  end if;
  insert into public.group_settings as s (chat_id, mitglied_rechte, langsam, regeln, regeln_stand)
    values (_chat, _rechte, _langsam, _text, case when _text is not null then now() end)
    on conflict (chat_id) do update set mitglied_rechte = excluded.mitglied_rechte, langsam = excluded.langsam, regeln = excluded.regeln,
      regeln_stand = case when excluded.regeln is null then null when excluded.regeln is distinct from s.regeln then now() else s.regeln_stand end;
end;
$$;

create or replace function public.group_rules_accept(_chat uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  update public.chat_members set regeln_ok = now() where chat_id = _chat and user_id = auth.uid();
end;
$$;

-- ---------------------------------------------------------
-- 6) Bestehende Funktionen auf die neuen Rechte umstellen
-- ---------------------------------------------------------
create or replace function public.add_group_member(_chat_id uuid, _user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _actor  text;
  _target text;
begin
  perform public.group_require(_chat_id, 'einladen', 'Du darfst hier keine Mitglieder hinzufügen.');
  select username into _target from public.profiles where id = _user_id;
  if _target is null then
    raise exception 'Nutzer nicht gefunden.';
  end if;
  if not public.is_friend(_user_id) then
    raise exception 'Du kannst nur Freunde hinzufügen.';
  end if;
  if exists (select 1 from public.group_bans where chat_id = _chat_id and user_id = _user_id) then
    raise exception 'Diese Person ist in der Gruppe gesperrt.';
  end if;

  insert into public.chat_members (chat_id, user_id, role, added_by)
  values (_chat_id, _user_id, 'member', auth.uid())
  on conflict (chat_id, user_id) do nothing;

  if found then
    select username into _actor from public.profiles where id = auth.uid();
    insert into public.messages (chat_id, sender_id, text)
    values (_chat_id, auth.uid(), coalesce(_actor, 'Fahrer') || ' hat ' || _target || ' zum Forum hinzugefügt.');
  end if;
end;
$$;

create or replace function public.join_public_group(_chat_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare _name text;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not exists (select 1 from public.chats where id = _chat_id and is_public and title is not null and user1_id = user2_id) then
    raise exception 'Dieses Forum ist nicht öffentlich.';
  end if;
  if exists (select 1 from public.group_bans where chat_id = _chat_id and user_id = auth.uid()) then
    raise exception 'Du kannst diesem Forum nicht beitreten.';
  end if;
  insert into public.chat_members (chat_id, user_id, role) values (_chat_id, auth.uid(), 'member')
  on conflict (chat_id, user_id) do nothing;
  if found then
    select username into _name from public.profiles where id = auth.uid();
    insert into public.messages (chat_id, sender_id, text)
    values (_chat_id, auth.uid(), coalesce(_name, 'Fahrer') || ' ist dem Forum beigetreten.');
  end if;
end;
$$;

-- Schreiben: im offiziellen Forum nur Website-Admins, in Gruppen nach Rechten, sonst die beiden Teilnehmer
create or replace function public.can_post_in_chat(_chat_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.chats c
    where c.id = _chat_id
      and case
            when c.title = 'GSRA Official / Community Forum' and c.user1_id = c.user2_id then public.is_site_admin()
            when c.title is not null and c.user1_id = c.user2_id then public.group_right(c.id, 'schreiben')
            else c.user1_id = auth.uid() or c.user2_id = auth.uid()
                 or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())
          end
  );
$$;

-- Bild und Beschreibung: Recht „gruppe“; beim offiziellen Forum die Website-Admins
create or replace function public.can_edit_group_profile(_chat text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  return public.group_right(_chat::uuid, 'gruppe')
      or (public.is_site_admin() and exists (
            select 1 from public.chats where id = _chat::uuid and title = 'GSRA Official / Community Forum'));
exception when invalid_text_representation then
  return false;
end;
$$;

drop policy if exists "Gruppenadmins können ihre Gruppe bearbeiten" on public.chats;
create policy "Gruppenadmins können ihre Gruppe bearbeiten" on public.chats
  for update to authenticated
  using (public.group_right(id, 'gruppe'))
  with check (public.group_right(id, 'gruppe'));

-- Wem ein Chat gehört, ist fest; der Name des offiziellen Forums ist vergeben; Name, Bild und Einstellungen einer Gruppe
-- ändert nur, wer sie verwalten darf (die Vorschau „last_message“ schreibt jedes Mitglied beim Senden).
-- Als Trigger, damit es auch gilt, falls eine der alten Zugriffsregeln aus der Anfangszeit (siehe 057) zu viel erlaubt.
create or replace function public.chats_owner_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if; -- Funktionen und Verwaltung
  if tg_op = 'UPDATE' and (new.id is distinct from old.id or new.user1_id is distinct from old.user1_id or new.user2_id is distinct from old.user2_id) then
    raise exception 'Wem ein Chat gehört, lässt sich nicht ändern.';
  end if;
  if (tg_op = 'INSERT' or new.title is distinct from old.title)
     and lower(regexp_replace(coalesce(new.title, ''), '\s+', '', 'g')) = 'gsraofficial/communityforum' and not public.is_site_admin() then
    raise exception 'Dieser Name ist für das offizielle Forum vergeben.';
  end if;
  if tg_op = 'INSERT' and (auth.uid() is null or auth.uid() not in (new.user1_id, new.user2_id)) then
    raise exception 'Du kannst Chats nur für dich selbst anlegen.';
  end if;
  if tg_op = 'UPDATE' and old.title is not null and old.user1_id = old.user2_id
     and (to_jsonb(new) - 'last_message' - 'updated_at') is distinct from (to_jsonb(old) - 'last_message' - 'updated_at')
     and not (case when old.title = 'GSRA Official / Community Forum' then public.is_site_admin() else public.group_right(old.id, 'gruppe') end) then
    raise exception 'Diese Gruppe darfst du nicht ändern.';
  end if;
  return new;
end;
$$;
revoke execute on function public.chats_owner_guard() from public, anon, authenticated;
drop trigger if exists gsra_chats_owner_guard on public.chats;
create trigger gsra_chats_owner_guard before insert or update on public.chats for each row execute function public.chats_owner_guard();

-- Löschen: Gruppen nur durch den Gründer, Einzelchats nur durch die Beteiligten, das offizielle Forum gar nicht
drop policy if exists "GSRA: Chats nur selbst löschen" on public.chats;
create policy "GSRA: Chats nur selbst löschen" on public.chats
  as restrictive for delete
  using (auth.uid() in (user1_id, user2_id) and title is distinct from 'GSRA Official / Community Forum');

-- ---------------------------------------------------------
-- 7) Nachrichten: Langsam-Modus, Dateien, Regeln – und Löschen für alle nach Rechten
-- ---------------------------------------------------------
create or replace function public.group_post_check(_chat uuid, _datei boolean, _neu boolean)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me     uuid := auth.uid();
  _rang   integer;
  _s      public.group_settings%rowtype;
  _m      public.chat_members%rowtype;
  _warten integer;
begin
  if _me is null then return; end if;
  _rang := public.group_rank_of(_chat, _me);
  if _rang < 0 or _rang >= 100000 then return; end if; -- kein Gruppenchat bzw. Gruppenadmin
  select * into _m from public.chat_members where chat_id = _chat and user_id = _me;
  if _m.stumm_bis > now() then
    raise exception 'Du bist in dieser Gruppe bis % Uhr stummgeschaltet.', to_char(_m.stumm_bis at time zone 'Europe/Berlin', 'DD.MM., HH24:MI');
  end if;
  if not _neu then return; end if;
  if _datei and not public.group_right_of(_chat, _me, 'dateien') then raise exception 'In dieser Gruppe darfst du keine Dateien senden.'; end if;
  select * into _s from public.group_settings where chat_id = _chat;
  if _s.regeln is not null and (_m.regeln_ok is null or _m.regeln_ok < _s.regeln_stand) then
    raise exception 'In dieser Gruppe gelten Regeln. Bitte bestätige sie zuerst.';
  end if;
  if coalesce(_s.langsam, 0) > 0 and not public.group_right_of(_chat, _me, 'loeschen') then
    select ceil(_s.langsam - extract(epoch from now() - max(created_at)))::integer into _warten
      from public.messages where sender_id = _me and chat_id = _chat and created_at > now() - make_interval(secs => _s.langsam);
    if _warten > 0 then
      raise exception 'Langsam-Modus: Du kannst in % wieder schreiben.', case when _warten >= 60 then ceil(_warten / 60.0) || ' Minuten' else _warten || ' Sekunden' end;
    end if;
  end if;
end;
$$;
revoke execute on function public.group_post_check(uuid, boolean, boolean) from public, anon;
grant execute on function public.group_post_check(uuid, boolean, boolean) to authenticated; -- der Trigger läuft mit den Rechten der Person

create or replace function public.messages_group_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then return new; end if; -- Hinweise der Funktionen („… hat die Gruppe verlassen.“)
  if tg_op = 'INSERT' then
    perform public.group_post_check(new.chat_id, (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null
                                                 or (to_jsonb(new) ->> 'file_path') is not null, true);
  elsif old.sender_id = auth.uid() and new.text is distinct from old.text
        and new.text not in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht') then
    perform public.group_post_check(new.chat_id, false, false); -- Stummgeschaltete ändern auch alte Beiträge nicht mehr
  end if;
  return new;
end;
$$;
revoke execute on function public.messages_group_guard() from public, anon, authenticated;
drop trigger if exists gsra_messages_group_guard on public.messages;
create trigger gsra_messages_group_guard before insert or update of text on public.messages for each row execute function public.messages_group_guard();

-- Darf ich die Nachricht dieser Person für alle löschen? Recht „loeschen“ und die Person steht nicht über mir
create or replace function public.group_can_delete(_chat uuid, _sender uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.group_right(_chat, 'loeschen')
     and public.group_rank_of(_chat, auth.uid()) >= public.group_rank_of(_chat, _sender);
$$;
revoke execute on function public.group_can_delete(uuid, uuid) from public, anon;
grant execute on function public.group_can_delete(uuid, uuid) to authenticated;

-- Schutz fremder Nachrichten: wie in 004, nur das Löschen für alle richtet sich jetzt nach dem Recht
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
     and public.group_can_delete(new.chat_id, old.sender_id) then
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

-- Dateien hochladen: wie in 072, in Gruppen dazu das Recht „dateien“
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
  return public.can_post_in_chat(_chat)
     and (public.group_rank_of(_chat, auth.uid()) < 0 or public.group_right(_chat, 'dateien'))
     and public.chat_upload_block() is null;
end;
$$;
revoke execute on function public.chat_attachment_upload_allowed(text) from public, anon;
grant execute on function public.chat_attachment_upload_allowed(text) to authenticated;

-- ---------------------------------------------------------
-- 8) Rechte der Funktionen
-- ---------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'group_state(uuid)', 'group_role_save(uuid, uuid, text, text, text[])', 'group_role_move(uuid, uuid, boolean)', 'group_role_delete(uuid, uuid)',
    'group_member_role_set(uuid, uuid, uuid, boolean)', 'group_member_mute(uuid, uuid, integer)', 'group_member_ban(uuid, uuid, boolean)',
    'group_settings_save(uuid, text[], integer, text)', 'group_rules_accept(uuid)', 'remove_group_member(uuid, uuid)', 'add_group_member(uuid, uuid)',
    'join_public_group(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Gruppen-Rollen 073' as pruefung,
       case when to_regprocedure('public.group_state(uuid)') is not null
             and to_regprocedure('public.group_role_save(uuid, uuid, text, text, text[])') is not null
             and pg_get_functiondef('public.can_post_in_chat(uuid)'::regprocedure) like '%group_right%'
             and exists (select 1 from pg_trigger where tgname = 'gsra_chats_owner_guard')
             and exists (select 1 from pg_trigger where tgname = 'gsra_messages_group_guard')
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chats'
                         and policyname = 'GSRA: Chats nur selbst löschen' and permissive = 'RESTRICTIVE')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.group_roles', 'select')
             and not has_table_privilege('authenticated', 'public.group_member_roles', 'insert')
             and not has_table_privilege('authenticated', 'public.group_settings', 'update')
             and not has_table_privilege('authenticated', 'public.group_bans', 'select')
             and not has_function_privilege('authenticated', 'public.group_right_of(uuid, uuid, text)', 'execute')
             and not has_function_privilege('anon', 'public.group_state(uuid)', 'execute')
            then 'ja' else 'NEIN' end;
