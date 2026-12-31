-- =========================================================
-- GSRA – 085: Messenger – Notizen, Entwürfe, Merken, Erinnern, Später senden, Checklisten (Wunsch 30.12.)
-- =========================================================
--  * Notizen: ein Chat mit sich selbst. In der Datenbank ein Chat ohne Titel, bei dem beide Personen gleich sind
--    (Gruppen haben immer einen Titel). Anlegen geht nur über notizen_chat(), je Person genau einer. Anrufe gibt es dort nicht.
--  * Entwürfe und Ordnung (angepinnt, archiviert, Ordner) liegen auf dem Gerät. Für die anderen eigenen Geräte steht eine
--    kleine Kopie hier; geschrieben wird höchstens beim Verlassen eines Chats und nur nach einer Änderung.
--  * Merken (Sternchen) und Erinnern: nur für einen selbst, niemand sonst erfährt davon.
--  * Später senden: ein einziger Auftrag im 5-Minuten-Takt. Er sendet als die Person selbst, damit genau dieselben Regeln
--    gelten wie beim Schreiben (Sperren, Blockierungen, Kanäle, Langsam-Modus …). Klappt es nicht, steht der Grund dabei.
--  * Leise senden: Die Nachricht ist da und zählt als neu, macht aber den Menüpunkt „Messenger“ nicht rot.
--  * Beim Öffnen des Messengers kommt alles in EINER Antwort (messenger_start). Keine neuen regelmäßigen Abfragen.
-- Voraussetzung: 079, 081. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.messenger_ablage (
  user_id    uuid not null references auth.users(id) on delete cascade,
  schluessel text not null check (schluessel = 'ordnung' or schluessel ~ '^e:[0-9a-f-]{36}(/[0-9a-f-]{36})?$'),
  wert       jsonb not null,
  stand      timestamptz not null default now(),
  primary key (user_id, schluessel)
);

-- Die Nachrichten-Nummer hat denselben Typ wie in public.messages (Muster aus 079)
do $$
declare _typ text;
begin
  select format_type(a.atttypid, a.atttypmod) into _typ from pg_attribute a where a.attrelid = 'public.messages'::regclass and a.attname = 'id';
  execute format($f$
    create table if not exists public.message_marks (
      user_id     uuid not null references auth.users(id) on delete cascade,
      message_id  %1$s not null references public.messages(id) on delete cascade,
      gemerkt     timestamptz,              -- Sternchen seit …
      erinnern_am timestamptz,              -- „Erinnere mich“
      primary key (user_id, message_id),
      check (gemerkt is not null or erinnern_am is not null)
    )$f$, _typ);
  execute format($f$
    create table if not exists public.messages_geplant (
      id           uuid primary key default gen_random_uuid(),
      user_id      uuid not null references auth.users(id) on delete cascade,
      chat_id      uuid not null references public.chats(id) on delete cascade,
      channel_id   uuid references public.group_channels(id) on delete cascade,
      text         text not null check (char_length(text) between 1 and 4000),
      antwort      %1$s references public.messages(id) on delete set null,
      leise        boolean not null default false,
      erwaehnt     uuid[],
      alle         boolean not null default false,
      aal          text,                    -- Zwei-Faktor war beim Planen bestätigt
      senden_am    timestamptz not null,
      fehler       text,
      created_at   timestamptz not null default now()
    )$f$, _typ);
end $$;
create index if not exists message_marks_message_idx on public.message_marks (message_id);
create index if not exists message_marks_erinnern_idx on public.message_marks (user_id, erinnern_am) where erinnern_am is not null;
create index if not exists messages_geplant_faellig_idx on public.messages_geplant (senden_am) where fehler is null;
create index if not exists messages_geplant_person_idx on public.messages_geplant (user_id, senden_am);
create index if not exists messages_geplant_chat_idx on public.messages_geplant (chat_id);

alter table public.messenger_ablage enable row level security;
alter table public.message_marks enable row level security;
alter table public.messages_geplant enable row level security;

do $$
declare t text;
begin
  foreach t in array array['messenger_ablage', 'message_marks', 'messages_geplant'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    -- Kommt je ein direkter Zugriff dazu: nie für Gesperrte und nie ohne bestätigten Zwei-Faktor-Code (is_banned prüft beides)
    execute format('drop policy if exists "GSRA: nicht für gesperrte Konten" on public.%I', t);
    execute format('create policy "GSRA: nicht für gesperrte Konten" on public.%I as restrictive for all to authenticated '
                   'using ((select not public.is_banned())) with check ((select not public.is_banned()))', t);
  end loop;
end $$;

alter table public.messages add column if not exists leise boolean not null default false;
alter table public.messages add column if not exists liste jsonb;   -- { titel, punkte: [{ t, ok, von }], alle }

-- ---------------------------------------------------------
-- 2) Notizen: der Chat mit sich selbst
-- ---------------------------------------------------------
create or replace function public.notizen_chat()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _id  uuid;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-notizen:' || _ich::text, 0));
  select c.id into _id from public.chats c where c.user1_id = _ich and c.user2_id = _ich and c.title is null order by c.created_at, c.id limit 1;
  if _id is null then
    insert into public.chats (user1_id, user2_id, title) values (_ich, _ich, null) returning id into _id;
  end if;
  return _id;
end;
$$;

-- Direkt (ohne die Funktion) lässt sich kein solcher Chat anlegen – sonst könnten es beliebig viele werden
drop policy if exists "GSRA: Notizen nur über notizen_chat" on public.chats;
create policy "GSRA: Notizen nur über notizen_chat" on public.chats
  as restrictive for insert to authenticated
  with check (title is not null or user1_id is distinct from user2_id);

-- In den Notizen gibt es niemanden zum Anrufen
create or replace function public.anrufe_notizen_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.chats c where c.id = new.chat_id and c.title is null and c.user1_id = c.user2_id) then
    raise exception 'In deinen Notizen kannst du niemanden anrufen.';
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_anrufe_notizen_guard on public.anrufe;
create trigger gsra_anrufe_notizen_guard before insert on public.anrufe for each row execute function public.anrufe_notizen_guard();

-- Konto gelöscht: Notizen gehen mit (delete_own_account kennt nur Gruppen und Chats zu zweit)
create or replace function public.notizen_weg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.messages where chat_id in (select c.id from public.chats c where c.user1_id = old.id and c.user2_id = old.id and c.title is null);
  delete from public.chat_favorites where chat_id in (select c.id from public.chats c where c.user1_id = old.id and c.user2_id = old.id and c.title is null);
  delete from public.chats where user1_id = old.id and user2_id = old.id and title is null;
  return old;
end;
$$;
drop trigger if exists gsra_notizen_weg on public.profiles;
create trigger gsra_notizen_weg before delete on public.profiles for each row execute function public.notizen_weg();

-- ---------------------------------------------------------
-- 3) Ablage: Entwürfe und Ordnung für die eigenen Geräte
-- ---------------------------------------------------------
create or replace function public.messenger_ablegen(_schluessel text, _wert jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _ich uuid := auth.uid();
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _schluessel is null or not (_schluessel = 'ordnung' or _schluessel ~ '^e:[0-9a-f-]{36}(/[0-9a-f-]{36})?$') then raise exception 'Das lässt sich hier nicht ablegen.'; end if;
  if _wert is null or _wert = 'null'::jsonb then
    delete from public.messenger_ablage where user_id = _ich and schluessel = _schluessel;
    return;
  end if;
  if jsonb_typeof(_wert) <> 'object' or octet_length(_wert::text) > 16000 then raise exception 'Das ist zu groß zum Ablegen.'; end if;
  insert into public.messenger_ablage (user_id, schluessel, wert) values (_ich, _schluessel, _wert)
  on conflict (user_id, schluessel) do update set wert = excluded.wert, stand = now();
  -- Höchstens 50 Entwürfe, keiner älter als 90 Tage
  delete from public.messenger_ablage a
   where a.user_id = _ich and a.schluessel <> 'ordnung'
     and (a.stand < now() - interval '90 days'
          or a.schluessel not in (select b.schluessel from public.messenger_ablage b where b.user_id = _ich and b.schluessel <> 'ordnung' order by b.stand desc, b.schluessel limit 50));
end;
$$;

-- ---------------------------------------------------------
-- 4) Merken und Erinnern
-- ---------------------------------------------------------
create or replace function public.nachricht_merken(_message public.messages.id%type, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _ich uuid := auth.uid();
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not coalesce(_an, false) then
    delete from public.message_marks where user_id = _ich and message_id = _message and erinnern_am is null;
    update public.message_marks set gemerkt = null where user_id = _ich and message_id = _message;
    return;
  end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-merken:' || _ich::text, 0));
  if (select count(*) from public.message_marks where user_id = _ich and gemerkt is not null) >= 300 then
    raise exception 'Du hast schon 300 Nachrichten gemerkt. Bitte nimm zuerst ein paar Sternchen weg.';
  end if;
  insert into public.message_marks (user_id, message_id, gemerkt) values (_ich, _message, now())
  on conflict (user_id, message_id) do update set gemerkt = coalesce(message_marks.gemerkt, now());
end;
$$;

create or replace function public.nachricht_erinnern(_message public.messages.id%type, _am timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _ich uuid := auth.uid();
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _am is null then
    delete from public.message_marks where user_id = _ich and message_id = _message and gemerkt is null;
    update public.message_marks set erinnern_am = null where user_id = _ich and message_id = _message;
    return;
  end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  if _am < now() or _am > now() + interval '1 year' then raise exception 'Bitte wähle einen Zeitpunkt in den nächsten 12 Monaten.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-merken:' || _ich::text, 0));
  if (select count(*) from public.message_marks where user_id = _ich and erinnern_am is not null and message_id <> _message) >= 50 then
    raise exception 'Du hast schon 50 Erinnerungen. Bitte lösche zuerst eine.';
  end if;
  insert into public.message_marks (user_id, message_id, erinnern_am) values (_ich, _message, _am)
  on conflict (user_id, message_id) do update set erinnern_am = excluded.erinnern_am;
end;
$$;

-- Kurzer Blick auf eine Nachricht für die eigenen Listen (Aufrufer prüft vorher, ob man sie sehen darf)
create or replace function public.nachricht_kurz(_message public.messages.id%type)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', m.id, 'chat', m.chat_id, 'kanal', m.channel_id, 'text', left(m.text, 300), 'am', m.created_at, 'von', m.sender_id,
           'name', (select p.username from public.profiles p where p.id = m.sender_id),
           'datei', (to_jsonb(m) ->> 'image_url') is not null, 'sprache', (to_jsonb(m) ->> 'audio_url') is not null)
    from public.messages m where m.id = _message;
$$;

-- Gemerkte Nachrichten, 50 je Seite, neueste Sternchen zuerst
create or replace function public.gemerkte_liste(_vor timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then '[]'::jsonb else coalesce((
    select jsonb_agg(public.nachricht_kurz(x.message_id) || jsonb_build_object('gemerkt', x.gemerkt) order by x.gemerkt desc)
      from (select k.message_id, k.gemerkt from public.message_marks k
             where k.user_id = auth.uid() and k.gemerkt is not null and (_vor is null or k.gemerkt < _vor) and public.nachricht_sichtbar(k.message_id)
             order by k.gemerkt desc limit 50) x), '[]'::jsonb) end;
$$;

-- Ist eine Erinnerung fällig? (für den roten Hinweis im Menü, Teil der vorhandenen Abfrage)
create or replace function public.erinnerung_faellig()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.message_marks k where k.user_id = auth.uid() and k.erinnern_am <= now());
$$;

-- ---------------------------------------------------------
-- 5) Später senden
-- ---------------------------------------------------------
create or replace function public.nachricht_planen(_chat uuid, _channel uuid, _text text, _am timestamptz, _antwort public.messages.id%type default null,
                                                   _leise boolean default false, _erwaehnt uuid[] default null, _alle boolean default false, _id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _t   text := btrim(coalesce(_text, ''));
  _z   public.messages_geplant%rowtype;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.can_post_in_channel(_chat, _channel) then raise exception 'In diesem Chat kannst du nicht schreiben.'; end if;
  if char_length(_t) not between 1 and 4000 then raise exception 'Eine geplante Nachricht darf 1 bis 4.000 Zeichen haben.'; end if;
  if _am is null or _am < now() or _am > now() + interval '1 year' then raise exception 'Bitte wähle einen Zeitpunkt in den nächsten 12 Monaten.'; end if;
  if _antwort is not null and not exists (select 1 from public.messages m where m.id = _antwort and m.chat_id = _chat) then _antwort := null; end if;
  _am := to_timestamp(ceil(extract(epoch from _am) / 300) * 300); -- der Auftrag läuft alle 5 Minuten
  if _id is not null then
    update public.messages_geplant set text = _t, senden_am = _am, leise = coalesce(_leise, false), erwaehnt = _erwaehnt[1:20], alle = coalesce(_alle, false),
           aal = auth.jwt() ->> 'aal', fehler = null
     where id = _id and user_id = _ich returning * into _z;
    if _z.id is null then raise exception 'Diese geplante Nachricht gibt es nicht mehr.'; end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('gsra-planen:' || _ich::text, 0));
    if (select count(*) from public.messages_geplant where user_id = _ich) >= 30 then
      raise exception 'Du hast schon 30 Nachrichten geplant. Bitte lösche zuerst eine.';
    end if;
    insert into public.messages_geplant (user_id, chat_id, channel_id, text, antwort, leise, erwaehnt, alle, aal, senden_am)
      values (_ich, _chat, _channel, _t, _antwort, coalesce(_leise, false), _erwaehnt[1:20], coalesce(_alle, false), auth.jwt() ->> 'aal', _am) returning * into _z;
  end if;
  return to_jsonb(_z) - 'user_id' - 'aal' - 'created_at';
end;
$$;

create or replace function public.geplant_loeschen(_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  delete from public.messages_geplant where id = _id and user_id = auth.uid();
  return found; -- false: schon gesendet
end;
$$;

-- Der Auftrag: sendet Fälliges als die Person selbst. Bewusst OHNE Besitzerrechte (security invoker), damit der Wechsel der
-- Rolle erlaubt ist; aufrufen kann ihn nur der Zeitplaner.
create or replace function public.geplante_senden()
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  _z    record;
  _n    integer := 0;
  _code text;
begin
  for _z in select * from public.messages_geplant where senden_am <= now() and fehler is null order by senden_am limit 500 for update skip locked loop
    begin
      perform set_config('request.jwt.claims', jsonb_build_object('sub', _z.user_id, 'role', 'authenticated', 'aal', coalesce(_z.aal, 'aal1'))::text, true);
      perform set_config('request.jwt.claim.sub', _z.user_id::text, true);
      set local role authenticated;
      insert into public.messages (chat_id, channel_id, sender_id, text, reply_to, leise, erwaehnt, alle_erwaehnt)
        values (_z.chat_id, _z.channel_id, _z.user_id, _z.text, _z.antwort, _z.leise, _z.erwaehnt, _z.alle);
      set local role none;
      delete from public.messages_geplant where id = _z.id;
      _n := _n + 1;
    exception when others then -- Rolle und Angaben springen dabei von selbst zurück
      get stacked diagnostics _code = returned_sqlstate;
      update public.messages_geplant
         set fehler = case when _code = 'P0001' then left(sqlerrm, 200) else 'In diesem Chat kannst du gerade nicht schreiben.' end
       where id = _z.id;
    end;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  delete from public.messages_geplant where fehler is not null and senden_am < now() - interval '30 days';
  return _n;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-geplante-nachrichten') then
    perform cron.unschedule('gsra-geplante-nachrichten');
  end if;
  perform cron.schedule('gsra-geplante-nachrichten', '*/5 * * * *', 'select public.geplante_senden()');
end $$;

-- ---------------------------------------------------------
-- 6) Alles für den Start des Messengers in einer Antwort
-- ---------------------------------------------------------
create or replace function public.messenger_start()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null or public.is_banned() then null else jsonb_build_object(
    'jetzt', round(extract(epoch from now()) * 1000), -- daran erkennt die Seite eine alte Antwort aus dem Offline-Speicher
    'planer', to_regclass('cron.job') is not null, -- ohne Zeitplaner bietet die Seite „Später senden“ nicht an
    'ablage', coalesce((select jsonb_agg(jsonb_build_object('k', a.schluessel, 'w', a.wert, 's', a.stand)) from public.messenger_ablage a where a.user_id = auth.uid()), '[]'::jsonb),
    'gemerkt', coalesce((select jsonb_agg(k.message_id) from public.message_marks k where k.user_id = auth.uid() and k.gemerkt is not null), '[]'::jsonb),
    'erinnern', coalesce((select jsonb_agg(public.nachricht_kurz(k.message_id) || jsonb_build_object('faellig', k.erinnern_am) order by k.erinnern_am)
                            from public.message_marks k where k.user_id = auth.uid() and k.erinnern_am is not null and public.nachricht_sichtbar(k.message_id)), '[]'::jsonb),
    'geplant', coalesce((select jsonb_agg(to_jsonb(g) - 'user_id' - 'aal' - 'created_at' order by g.senden_am) from public.messages_geplant g where g.user_id = auth.uid()), '[]'::jsonb)) end;
$$;

-- ---------------------------------------------------------
-- 7) Checklisten
-- ---------------------------------------------------------
create or replace function public.liste_text(_l jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select '☑️ ' || (_l ->> 'titel') || coalesce((select string_agg(E'\n• ' || (p.x ->> 't'), '' order by p.n) from jsonb_array_elements(_l -> 'punkte') with ordinality p(x, n)), '');
$$;

create or replace function public.liste_pruefen(_l jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  _titel text := btrim(coalesce(_l ->> 'titel', ''));
  _aus   jsonb;
begin
  if jsonb_typeof(_l) is distinct from 'object' or jsonb_typeof(_l -> 'punkte') is distinct from 'array' then raise exception 'Diese Checkliste ist unvollständig.'; end if;
  if char_length(_titel) not between 1 and 120 or _titel ~ '[[:cntrl:]]' then raise exception 'Der Titel darf 1 bis 120 Zeichen haben.'; end if;
  if jsonb_array_length(_l -> 'punkte') not between 1 and 30 then raise exception 'Eine Checkliste hat 1 bis 30 Punkte.'; end if;
  if exists (select 1 from jsonb_array_elements(_l -> 'punkte') p where jsonb_typeof(p -> 't') is distinct from 'string' or char_length(btrim(p ->> 't')) not between 1 and 150 or (p ->> 't') ~ '[[:cntrl:]]') then
    raise exception 'Jeder Punkt darf 1 bis 150 Zeichen haben.';
  end if;
  select jsonb_agg(jsonb_build_object('t', btrim(p.x ->> 't'), 'ok', false) order by p.n) into _aus from jsonb_array_elements(_l -> 'punkte') with ordinality p(x, n);
  return jsonb_build_object('titel', _titel, 'punkte', _aus, 'alle', coalesce(_l -> 'alle' = 'true'::jsonb, false));
end;
$$;

create or replace function public.messages_liste_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.liste is not null then
      if new.umfrage is not null or (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null
         or (to_jsonb(new) ->> 'file_path') is not null or coalesce(jsonb_typeof(to_jsonb(new) -> 'sticker'), 'null') <> 'null' then
        raise exception 'Eine Checkliste kann keine Dateien enthalten.';
      end if;
      new.liste := public.liste_pruefen(new.liste);
      new.text := public.liste_text(new.liste); -- für Vorschau, Suche, Meldungen und ältere App-Stände
    end if;
    return new;
  end if;
  if current_user = 'authenticated' and (new.liste is distinct from old.liste or new.leise is distinct from old.leise) then
    raise exception 'Eine Checkliste lässt sich nur über ihre Häkchen ändern.';
  end if;
  if new.text is distinct from old.text and old.liste is not null then
    if new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.liste := null;
    elsif current_user = 'authenticated' then
      raise exception 'Eine Checkliste lässt sich nicht als Text bearbeiten.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_messages_liste_guard on public.messages;
create trigger gsra_messages_liste_guard before insert or update on public.messages for each row execute function public.messages_liste_guard();

-- Abhaken: wer die Liste geschickt hat – oder alle im Chat, wenn sie so angelegt ist. Der Stand kommt über die vorhandene Live-Verbindung.
create or replace function public.liste_haken(_message public.messages.id%type, _nr integer, _an boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich   uuid := auth.uid();
  _l     jsonb;
  _von   uuid;
  _alt   jsonb;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  select m.liste, m.sender_id into _l, _von from public.messages m where m.id = _message for update;
  if _l is null then raise exception 'Diese Checkliste gibt es nicht mehr.'; end if;
  if _von is distinct from _ich and not (_l -> 'alle' = 'true'::jsonb) then raise exception 'Nur wer die Checkliste geschickt hat, kann hier abhaken.'; end if;
  _alt := _l -> 'punkte' -> coalesce(_nr, -1);
  if _nr is null or _nr < 0 or _alt is null then raise exception 'Diesen Punkt gibt es nicht.'; end if;
  if (_alt -> 'ok') = to_jsonb(coalesce(_an, false)) then return _l; end if;
  _l := jsonb_set(_l, array['punkte', _nr::text], jsonb_build_object('t', _alt -> 't', 'ok', coalesce(_an, false)) || case when _an then jsonb_build_object('von', _ich) else '{}'::jsonb end);
  update public.messages set liste = _l where id = _message;
  return _l;
end;
$$;

-- Punkt ergänzen: nur, wer die Liste geschickt hat (der Text der Nachricht ändert sich mit)
create or replace function public.liste_punkt(_message public.messages.id%type, _text text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _ich uuid := auth.uid();
  _t   text := btrim(coalesce(_text, ''));
  _l   jsonb;
begin
  if _ich is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not public.nachricht_sichtbar(_message) then raise exception 'Diese Nachricht gibt es nicht mehr.'; end if;
  select m.liste into _l from public.messages m where m.id = _message and m.sender_id = _ich for update;
  if _l is null then raise exception 'Nur wer die Checkliste geschickt hat, kann Punkte ergänzen.'; end if;
  if char_length(_t) not between 1 and 150 or _t ~ '[[:cntrl:]]' then raise exception 'Jeder Punkt darf 1 bis 150 Zeichen haben.'; end if;
  if jsonb_array_length(_l -> 'punkte') >= 30 then raise exception 'Eine Checkliste hat höchstens 30 Punkte.'; end if;
  _l := jsonb_set(_l, '{punkte}', (_l -> 'punkte') || jsonb_build_object('t', _t, 'ok', false));
  update public.messages set liste = _l, text = public.liste_text(_l) where id = _message;
  return _l;
end;
$$;

-- ---------------------------------------------------------
-- 7b) Reaktionen: nur kurze Zeichen (Fund 30.12.: Über die Schnittstelle ließ sich beliebiger Text als „Emoji“ ablegen, den die
--     Seite als HTML eingesetzt hat. Die Seite setzt ihn jetzt als Text ein, die Datenbank nimmt so etwas nicht mehr an.)
-- ---------------------------------------------------------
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
  return new;
end;
$$;
drop trigger if exists gsra_messages_reaktion_guard on public.messages;
create trigger gsra_messages_reaktion_guard before insert or update on public.messages for each row execute function public.messages_reaktion_guard();

-- ---------------------------------------------------------
-- 8) Roter Hinweis im Menü: leise Nachrichten zählen nicht, fällige Erinnerungen schon
-- ---------------------------------------------------------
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
      or public.erinnerung_faellig()
      or exists (
           select 1
             from public.eigene_chat_ids() as k(id)
             left join public.chat_reads r on r.chat_id = k.id and r.user_id = _ich
             left join public.chat_mutes s on s.chat_id = k.id and s.user_id = _ich and s.bis > now() -- stumm: nur eigene Erwähnungen
            where exists (select 1 from public.messages m
                           where m.chat_id = k.id
                             and m.sender_id is distinct from _ich
                             and not m.leise
                             and (s.bis is null or _ich = any (m.erwaehnt))
                             and m.created_at > greatest(now() - interval '30 days', coalesce(r.last_read_at, '-infinity'::timestamptz)))
               -- Willkommensnachricht im offiziellen Forum: gilt als neu, bis es einmal geöffnet wurde
               or (r.last_read_at is null and s.bis is null and k.id = public.offizielles_forum_id())
         );
end;
$$;

-- ---------------------------------------------------------
-- 9) Rechte der Funktionen: Gäste nichts, interne auch für Angemeldete nicht
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'notizen_chat', 'messenger_ablegen', 'nachricht_merken', 'nachricht_erinnern', 'gemerkte_liste', 'erinnerung_faellig', 'nachricht_planen', 'geplant_loeschen',
      'messenger_start', 'liste_haken', 'liste_punkt', 'liste_text', 'liste_pruefen',
      'nachricht_kurz', 'geplante_senden', 'anrufe_notizen_guard', 'notizen_weg']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('nachricht_kurz', 'geplante_senden', 'anrufe_notizen_guard', 'notizen_weg') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- messenger_hinweis fragt den Menüpunkt auch für Gäste ab (Antwort: nein), bevor erinnerung_faellig an die Reihe kommt

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Messenger: Notizen, Entwürfe, Merken, Später senden 085' as pruefung,
       case when to_regprocedure('public.notizen_chat()') is not null
             and to_regprocedure('public.messenger_start()') is not null
             and to_regprocedure('public.messenger_ablegen(text, jsonb)') is not null
             and pg_get_functiondef('public.messenger_hinweis()'::regprocedure) like '%erinnerung_faellig%'
             and (select count(*) from pg_trigger where tgname in ('gsra_messages_liste_guard', 'gsra_messages_reaktion_guard', 'gsra_anrufe_notizen_guard', 'gsra_notizen_weg')) = 4
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chats' and policyname = 'GSRA: Notizen nur über notizen_chat' and permissive = 'RESTRICTIVE')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen, Auftrag nur für den Zeitplaner',
       case when not has_table_privilege('authenticated', 'public.messenger_ablage', 'select')
             and not has_table_privilege('authenticated', 'public.message_marks', 'select')
             and not has_table_privilege('authenticated', 'public.messages_geplant', 'insert')
             and not has_function_privilege('anon', 'public.messenger_start()', 'execute')
             and not has_function_privilege('anon', 'public.notizen_chat()', 'execute')
             and not has_function_privilege('authenticated', 'public.geplante_senden()', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Später senden: Auftrag im Zeitplaner',
       case when to_regclass('cron.job') is null then 'kein Zeitplaner – die Seite bietet „Später senden“ dann nicht an' else 'aktiv (alle 5 Minuten)' end;
