-- =========================================================
-- GSRA – 081: Anrufe, Video und Sprachräume (Wunsch 29.12.)
-- =========================================================
--  * Ton und Bild laufen direkt zwischen den Geräten – verschlüsselt und nie über diese Datenbank.
--    Hier steht nur, wer gerade wo mitspricht, und die Datenbank überbringt die Signale zum Verbinden.
--  * Einzelanruf: klingelt beim anderen. Gruppenanruf: klingelt in privaten Gruppen mit bis zu 8 Mitgliedern.
--    Sprachraum: ein Kanal zum Reden, in den man einfach hineingeht – ohne Klingeln.
--  * Höchstens 8 Personen je Anruf (alle Geräte sind direkt miteinander verbunden).
--  * Signale verschickt nur die Datenbank: Sie trägt den Absender selbst ein, niemand kann sich als jemand anderes
--    ausgeben. Jede Person hört nur ihren eigenen, privaten Echtzeit-Kanal „person:<eigene Nummer>“.
--  * Bei einer direkten Verbindung sehen die anderen im Anruf die eigene IP-Adresse. Darum: Anrufen geht nur unter
--    Freunden oder wenn beide im Chat geschrieben haben, und öffentliche Gruppen bekommen Anrufe erst mit einem
--    Vermittlungs-Server (gsra_werte „anruf_relay“ = 1), der die Adressen verbirgt.
-- Voraussetzung: 080. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.anrufe (
  id           uuid primary key default gen_random_uuid(),
  chat_id      uuid not null references public.chats(id) on delete cascade,
  channel_id   uuid references public.group_channels(id) on delete cascade, -- Sprachraum; leer = Anruf im Chat
  video        boolean not null default false,
  starter      uuid references auth.users(id) on delete set null,
  started_at   timestamptz not null default now(),
  angenommen_am timestamptz,                                                -- ab der zweiten Person
  ended_at     timestamptz,
  personen     smallint not null default 1                                  -- wie viele insgesamt dabei waren
);
create unique index if not exists anrufe_einer_je_ort on public.anrufe (chat_id, (coalesce(channel_id, chat_id))) where ended_at is null;
create index if not exists anrufe_starter_idx on public.anrufe (starter, started_at desc);

create table if not exists public.anruf_teilnehmer (
  anruf_id   uuid not null references public.anrufe(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  sitzung    uuid not null,                              -- dieses Gerät; ein zweites Gerät löst das erste ab
  seit       timestamptz not null default now(),
  zuletzt    timestamptz not null default now(),         -- Lebenszeichen, alle 30 Sekunden
  dabei      boolean not null default true,
  ton        boolean not null default true,
  bild       boolean not null default false,
  schirm     boolean not null default false,
  raus_bis   timestamptz,                                -- von einem Moderator entfernt
  signale    integer not null default 0,
  signale_ab timestamptz not null default now(),
  primary key (anruf_id, user_id)
);
create index if not exists anruf_teilnehmer_user_idx on public.anruf_teilnehmer (user_id) where dabei;

do $$
declare t text;
begin
  foreach t in array array['anrufe', 'anruf_teilnehmer'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

alter table public.messages add column if not exists anruf jsonb;  -- füllt nur die Datenbank
create index if not exists messages_anruf_idx on public.messages ((anruf ->> 'id')) where anruf is not null;

insert into public.gsra_werte (name, zahl, notiz) values
  ('anruf_personen', 8, 'Höchstzahl je Anruf und Sprachraum (alle Geräte sind direkt verbunden)'),
  ('anruf_relay', 0, '1 = Vermittlungs-Server ist eingerichtet (Funktion anruf-verbindung); erst dann Anrufe in öffentlichen Gruppen')
on conflict (name) do nothing;

-- ---------------------------------------------------------
-- 2) Echtzeit: jede Person hört nur ihren eigenen Kanal, senden kann nur die Datenbank
-- ---------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is null then return; end if;
  execute 'drop policy if exists "GSRA: eigener Kanal" on realtime.messages';
  execute $p$create policy "GSRA: eigener Kanal" on realtime.messages for select to authenticated
             using (extension = 'broadcast' and (select realtime.topic()) = 'person:' || (select auth.uid())::text)$p$;
end $$;

create or replace function public.anruf_senden(_an uuid, _daten jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform realtime.send(_daten, 'anruf', 'person:' || _an::text, true);
end;
$$;

-- ---------------------------------------------------------
-- 3) Wer darf wo mitsprechen?
-- ---------------------------------------------------------
-- 'nein', 'hoeren' (nur zuhören) oder 'sprechen'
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
    return case when not _stumm and public.group_right_of(_chat, _user, 'schreiben') then 'sprechen' else 'hoeren' end;
  end if;
  if not exists (select 1 from public.group_channels k where k.id = _channel and k.chat_id = _chat and k.art = 'sprache') then return 'nein'; end if;
  _stufe := public.channel_stufe(_channel, _user);
  return case when _stufe < 1 then 'nein' when _stufe >= 2 and not _stumm then 'sprechen' else 'hoeren' end;
end;
$$;

-- Wer ist gerade dabei? (nur mit frischem Lebenszeichen)
create or replace function public.anruf_liste(_anruf uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.user_id, 'name', coalesce(p.username, 'Fahrer'), 'avatar', p.avatar_url, 'sitzung', t.sitzung, 'seit', t.seit,
                                               'ton', t.ton, 'bild', t.bild, 'schirm', t.schirm, 'spricht', public.anruf_zugang(a.chat_id, a.channel_id, t.user_id) = 'sprechen')
                            order by t.seit, t.user_id), '[]'::jsonb)
    from public.anrufe a join public.anruf_teilnehmer t on t.anruf_id = a.id left join public.profiles p on p.id = t.user_id
   where a.id = _anruf and a.ended_at is null and t.dabei and t.zuletzt > now() - interval '90 seconds';
$$;

-- Neuer Stand an alle im Anruf (_ausser: wer ihn gerade selbst ausgelöst hat)
create or replace function public.anruf_melden(_anruf uuid, _ausser uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _liste jsonb := public.anruf_liste(_anruf);
  _wer   uuid;
begin
  for _wer in select (x ->> 'id')::uuid from jsonb_array_elements(_liste) x loop
    if _wer is distinct from _ausser then
      perform public.anruf_senden(_wer, jsonb_build_object('art', 'stand', 'anruf', _anruf, 'liste', _liste));
    end if;
  end loop;
end;
$$;

-- Bei wem klingelt es? Einzelchat: der andere. Gruppe: nur private mit bis zu 8 Mitgliedern. Stumme Chats klingeln nie.
create or replace function public.anruf_klingelziele(_chat uuid, _von uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with ziele as (
    select case when c.user1_id = _von then c.user2_id else c.user1_id end as id from public.chats c
     where c.id = _chat and (c.title is null or c.user1_id is distinct from c.user2_id)
    union
    select m.user_id from public.chat_members m join public.chats c on c.id = m.chat_id
     where m.chat_id = _chat and c.title is not null and c.user1_id = c.user2_id and not coalesce(c.is_public, false)
       and (select count(*) from public.chat_members x where x.chat_id = _chat) <= 8
    union
    select c.user1_id from public.chats c
     where c.id = _chat and c.title is not null and c.user1_id = c.user2_id and not coalesce(c.is_public, false)
       and (select count(*) from public.chat_members x where x.chat_id = _chat) <= 8)
  select z.id from ziele z
   where z.id is not null and z.id <> _von
     and not exists (select 1 from public.chat_mutes s where s.chat_id = _chat and s.user_id = z.id and s.bis > now())
     and not exists (select 1 from public.user_blocks b where (b.blocker_id = z.id and b.blocked_id = _von) or (b.blocker_id = _von and b.blocked_id = z.id));
$$;

-- ---------------------------------------------------------
-- 4) Starten, beitreten, Lebenszeichen, auflegen
-- ---------------------------------------------------------
-- Zeile im Chat: „📞 Sprachanruf“; nach dem Ende stehen Dauer und Personen dabei
create or replace function public.anruf_beenden(_id uuid, _ende text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _a    public.anrufe%rowtype;
  _wer  uuid;
  _art  text;
begin
  update public.anrufe set ended_at = now() where id = _id and ended_at is null returning * into _a;
  if _a.id is null then return; end if;
  _art := case when _a.angenommen_am is not null then 'beendet' when _ende = 'abgelehnt' then 'abgelehnt' else 'verpasst' end;
  for _wer in select t.user_id from public.anruf_teilnehmer t where t.anruf_id = _id and t.dabei loop
    perform public.anruf_senden(_wer, jsonb_build_object('art', 'ende', 'anruf', _id, 'ende', _art));
  end loop;
  if _a.channel_id is null then
    for _wer in select public.anruf_klingelziele(_a.chat_id, _a.starter) loop
      perform public.anruf_senden(_wer, jsonb_build_object('art', 'still', 'anruf', _id));
    end loop;
    update public.messages m
       set anruf = jsonb_build_object('id', _id, 'video', _a.video, 'ende', _art, 'personen', _a.personen,
                                      'dauer', case when _a.angenommen_am is null then 0 else greatest(1, extract(epoch from now() - _a.angenommen_am)::integer) end),
           text = case when _art = 'verpasst' then '📞 Verpasster Anruf' when _a.video then '📹 Videoanruf' else '📞 Sprachanruf' end
     where m.anruf is not null and m.anruf ->> 'id' = _id::text;
  end if;
  update public.anruf_teilnehmer set dabei = false where anruf_id = _id;
end;
$$;

-- Verstummte Geräte entfernen und leere Anrufe beenden (läuft nebenbei bei jedem Beitritt und Lebenszeichen)
create or replace function public.anruf_pruefen(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _a public.anrufe%rowtype;
  _n integer;
begin
  update public.anruf_teilnehmer set dabei = false where anruf_id = _id and dabei and zuletzt <= now() - interval '90 seconds';
  select * into _a from public.anrufe where id = _id and ended_at is null;
  if _a.id is null then return; end if;
  select count(*) into _n from public.anruf_teilnehmer where anruf_id = _id and dabei;
  if _n = 0 or (_n = 1 and _a.angenommen_am is not null and exists (select 1 from public.chats c where c.id = _a.chat_id and (c.title is null or c.user1_id is distinct from c.user2_id))) then
    perform public.anruf_beenden(_id, 'beendet');
  end if;
end;
$$;

create or replace function public.anruf_verlassen(_anruf uuid, _sitzung uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _me uuid := auth.uid();
begin
  if _me is null then return; end if;
  update public.anruf_teilnehmer set dabei = false where anruf_id = _anruf and user_id = _me and dabei and (_sitzung is null or sitzung = _sitzung);
  if not found then return; end if;
  perform public.anruf_pruefen(_anruf);
  perform public.anruf_melden(_anruf);
end;
$$;

-- Startet einen Anruf oder tritt dem laufenden bei. _channel: Sprachraum. Antwort: Nummer, Teilnehmer, darf ich sprechen?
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
                            'spricht', _zugang = 'sprechen', 'liste', public.anruf_liste(_a.id), 'relay', public.gsra_wert('anruf_relay', 0) >= 1,
                            'verbergen', coalesce(_c.is_public, false), 'stufe', public.plan_of(_me));
end;
$$;

-- Lebenszeichen und eigener Zustand. Antwort: aktuelle Teilnehmer; leer = nicht mehr dabei (aufgelegt, entfernt, abgelöst)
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

-- Verbindungsdaten an genau eine Person im selben Anruf. Den Absender trägt die Datenbank ein.
create or replace function public.anruf_signal(_anruf uuid, _an uuid, _sitzung uuid, _daten jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _t  public.anruf_teilnehmer%rowtype;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if jsonb_typeof(_daten) is distinct from 'object' or pg_column_size(_daten) > 65536 or octet_length(_daten::text) > 200000 then raise exception 'Diese Verbindungsdaten sind ungültig.'; end if;
  update public.anruf_teilnehmer
     set signale = case when signale_ab < now() - interval '1 minute' then 1 else signale + 1 end,
         signale_ab = case when signale_ab < now() - interval '1 minute' then now() else signale_ab end
   where anruf_id = _anruf and user_id = _me and dabei and sitzung = _sitzung returning * into _t;
  if _t.user_id is null or not exists (select 1 from public.anruf_teilnehmer t join public.anrufe a on a.id = t.anruf_id
                                        where t.anruf_id = _anruf and t.user_id = _an and t.dabei and a.ended_at is null and _an <> _me) then
    raise exception 'Diese Person ist nicht mehr im Anruf.';
  end if;
  if _t.signale > 400 then raise exception 'Zu viele Verbindungsversuche. Bitte lege auf und versuche es noch einmal.'; end if;
  perform public.anruf_senden(_an, jsonb_build_object('art', 'signal', 'anruf', _anruf, 'von', _me, 'sitzung', _sitzung, 'daten', _daten));
end;
$$;

-- Ablehnen: Einzelanruf endet für beide; in Gruppen hört es nur bei mir auf zu klingeln
create or replace function public.anruf_ablehnen(_anruf uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _a  public.anrufe%rowtype;
begin
  if _me is null then return; end if;
  select * into _a from public.anrufe where id = _anruf and ended_at is null;
  if _a.id is null or _a.starter = _me or _a.channel_id is not null or public.anruf_zugang(_a.chat_id, null, _me) = 'nein' then return; end if;
  if _a.angenommen_am is null and exists (select 1 from public.chats c where c.id = _a.chat_id and (c.title is null or c.user1_id is distinct from c.user2_id)) then
    perform public.anruf_beenden(_anruf, 'abgelehnt');
  else
    perform public.anruf_senden(_me, jsonb_build_object('art', 'still', 'anruf', _anruf));
  end if;
end;
$$;

-- Laufende Anrufe eines Chats – für „Beitreten“ und die Namen unter den Sprachräumen. Leer = keine
create or replace function public.anruf_raeume(_chat uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.zeile), '[]'::jsonb) from (
    select jsonb_build_object('id', a.id, 'kanal', a.channel_id, 'video', a.video, 'seit', coalesce(a.angenommen_am, a.started_at), 'liste', public.anruf_liste(a.id)) as zeile
      from public.anrufe a
     where a.chat_id = _chat and a.ended_at is null and not public.is_banned() and public.anruf_zugang(_chat, a.channel_id, auth.uid()) <> 'nein') x
   where jsonb_array_length(x.zeile -> 'liste') > 0;
$$;

-- Moderation: jemanden aus dem Anruf nehmen (10 Minuten Pause). Braucht das Recht „stumm“ und einen höheren Rang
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
  _me := public.group_require(_a.chat_id, 'stumm', 'Du darfst hier niemanden entfernen.');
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

-- Sprachraum anlegen: dieselben Regeln wie jeder Kanal, nur die Art ist eine andere
create or replace function public.group_raum_neu(_chat uuid, _name text, _thema text, _rechte jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare _id uuid := public.group_channel_save(_chat, null, _name, _thema, null, _rechte);
begin
  update public.group_channels set art = 'sprache' where id = _id;
  return _id;
end;
$$;

-- Alle 5 Minuten: Anrufe beenden, deren Geräte einfach weg sind; Teilnehmerlisten und Anrufe nach 30 Tagen löschen
create or replace function public.anrufe_aufraeumen()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid;
  _n  integer := 0;
begin
  for _id in select a.id from public.anrufe a where a.ended_at is null and not exists (
               select 1 from public.anruf_teilnehmer t where t.anruf_id = a.id and t.dabei and t.zuletzt > now() - interval '90 seconds') loop
    perform public.anruf_pruefen(_id);
    _n := _n + 1;
  end loop;
  delete from public.anrufe where ended_at < now() - interval '30 days';
  return _n;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-anrufe-aufraeumen') then perform cron.unschedule('gsra-anrufe-aufraeumen'); end if;
  perform cron.schedule('gsra-anrufe-aufraeumen', '*/5 * * * *', 'select public.anrufe_aufraeumen()');
end $$;

-- ---------------------------------------------------------
-- 5) Anruf-Zeilen im Chat: nur die Datenbank schreibt sie
-- ---------------------------------------------------------
create or replace function public.messages_anruf_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.text is distinct from old.text and new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                                           'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.anruf := null;
    elsif current_user = 'authenticated' and (new.anruf is distinct from old.anruf or (old.anruf is not null and new.text is distinct from old.text)) then
      raise exception 'Ein Anruf lässt sich nicht bearbeiten.';
    end if;
  elsif current_user = 'authenticated' then
    new.anruf := null;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_anruf_guard on public.messages;
create trigger gsra_messages_anruf_guard before insert or update on public.messages for each row execute function public.messages_anruf_guard();

-- ---------------------------------------------------------
-- 6) Rechte der Funktionen
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'anruf_senden', 'anruf_zugang', 'anruf_liste', 'anruf_melden', 'anruf_klingelziele', 'anruf_beenden', 'anruf_pruefen', 'anruf_verlassen', 'anruf_beitreten',
      'anruf_puls', 'anruf_signal', 'anruf_ablehnen', 'anruf_raeume', 'anruf_entfernen', 'group_raum_neu', 'anrufe_aufraeumen', 'messages_anruf_guard']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('anruf_verlassen', 'anruf_beitreten', 'anruf_puls', 'anruf_signal', 'anruf_ablehnen', 'anruf_raeume', 'anruf_entfernen', 'group_raum_neu', 'messages_anruf_guard') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Anrufe und Sprachräume 081' as pruefung,
       case when to_regprocedure('public.anruf_beitreten(uuid, uuid, boolean, uuid)') is not null
             and to_regprocedure('public.anruf_signal(uuid, uuid, uuid, jsonb)') is not null
             and to_regprocedure('public.group_raum_neu(uuid, text, text, jsonb)') is not null
             and exists (select 1 from pg_trigger where tgname = 'gsra_messages_anruf_guard')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Echtzeit: jede Person hört nur ihren eigenen Kanal, senden kann nur die Datenbank',
       case when to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then 'NEIN – realtime.send fehlt'
            when (select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'GSRA: eigener Kanal') = 1
             and not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd in ('INSERT', 'ALL'))
            then 'ja' else 'NEIN' end
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.anrufe', 'select')
             and not has_table_privilege('authenticated', 'public.anruf_teilnehmer', 'select')
             and not has_function_privilege('anon', 'public.anruf_beitreten(uuid, uuid, boolean, uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.anruf_senden(uuid, jsonb)', 'execute')
             and not has_function_privilege('authenticated', 'public.anruf_beenden(uuid, text)', 'execute')
            then 'ja' else 'NEIN' end;
