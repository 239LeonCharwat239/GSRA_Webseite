-- =========================================================
-- GSRA – 080: Sticker und GIFs im Messenger (Wunsch 29.12.)
-- =========================================================
--  * GSRA-Sticker: gehören zur Webseite, in der Nachricht steht nur ihr Name.
--  * Eigene Sticker und GIFs: entstehen auf dem Gerät, liegen im Speicher „sticker“ und lassen sich beliebig oft senden,
--    ohne dass die Datei noch einmal hochgeladen wird. Ein GIF ist ein kurzes Video ohne Ton.
--  * Hochladen geht nur auf einen Platz, den die Datenbank vorher vergeben hat (sticker_neu). Damit gelten die Grenzen
--    immer: 30 neue je Stunde, 200 je Person, 400 KB je Sticker, 2 MB je GIF.
--  * Der Speicher ist über die genaue Adresse lesbar (wie Profilbilder), sein Inhalt lässt sich aber nicht auflisten.
--    Der Dateiname ist zufällig und verrät nicht, wer den Sticker gemacht hat.
--  * Wer einen Sticker bekommt, kann ihn behalten. Wer ihn gemacht hat (oder ein Admin), kann ihn überall löschen:
--    Er verschwindet aus allen Chats, die Datei 30 Tage später (Beweissicherung), bei Admins sofort.
-- Voraussetzung: 079. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.sticker (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  art        text not null check (art in ('sticker', 'gif')),
  pfad       text not null unique check (pfad ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png|mp4)$'),
  breite     smallint not null check (breite between 32 and 1024),
  hoehe      smallint not null check (hoehe between 32 and 1024),
  bereit     boolean not null default false,          -- erst true, wenn die Datei wirklich da ist und passt
  created_at timestamptz not null default now()
);
create index if not exists sticker_owner_idx on public.sticker (owner_id, created_at desc);

create table if not exists public.sticker_sammlung (
  user_id    uuid not null references auth.users(id) on delete cascade,
  sticker_id uuid not null references public.sticker(id) on delete cascade,
  added_at   timestamptz not null default now(),
  used_at    timestamptz not null default now(),
  primary key (user_id, sticker_id)
);
create index if not exists sticker_sammlung_sticker_idx on public.sticker_sammlung (sticker_id);

alter table public.sticker enable row level security;
alter table public.sticker_sammlung enable row level security;

do $$
declare t text;
begin
  foreach t in array array['sticker', 'sticker_sammlung'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

alter table public.messages add column if not exists sticker jsonb;          -- füllt nur die Datenbank (sticker_pruefen)
alter table public.message_history add column if not exists sticker jsonb;
create index if not exists messages_sticker_idx on public.messages ((sticker ->> 'id')) where sticker is not null;

-- ---------------------------------------------------------
-- 2) Speicher „sticker“
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sticker', 'sticker', true, 2097152, array['image/webp', 'image/png', 'video/mp4'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Gelöschte Dateien räumt dieselbe Warteschlange weg wie bei den anderen Speichern. „lackierungen“ gehört zu 082 und steht
-- schon hier, damit 080 auch nach 082 ausgeführt werden kann (live am 30.12. so passiert)
alter table public.storage_cleanup_queue drop constraint if exists storage_cleanup_queue_bucket_check;
alter table public.storage_cleanup_queue add constraint storage_cleanup_queue_bucket_check
  check (bucket in ('chat_attachments', 'avatars', 'marketplace', 'liveries', 'videos', 'sticker', 'lackierungen'));

-- Hochladen: nur auf den eigenen, frisch vergebenen Platz und nur einmal
create or replace function public.sticker_upload_allowed(_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and not public.is_banned() and exists (
    select 1 from public.sticker s
     where s.pfad = _name and s.owner_id = auth.uid() and not s.bereit and s.created_at > now() - interval '15 minutes');
$$;

drop policy if exists "GSRA Sticker hochladen" on storage.objects;
create policy "GSRA Sticker hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sticker' and public.sticker_upload_allowed(name));
drop policy if exists "GSRA Sticker nur auf eigenen Platz (Sperre)" on storage.objects;
create policy "GSRA Sticker nur auf eigenen Platz (Sperre)" on storage.objects
  as restrictive for insert
  with check (bucket_id <> 'sticker' or public.sticker_upload_allowed(name));
-- Niemand listet den Speicher auf; während des Hochladens sieht man nur die eigene Datei
drop policy if exists "GSRA Sticker lesen" on storage.objects;
create policy "GSRA Sticker lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'sticker' and public.sticker_upload_allowed(name));
drop policy if exists "GSRA Sticker nicht auflisten (Sperre)" on storage.objects;
create policy "GSRA Sticker nicht auflisten (Sperre)" on storage.objects
  as restrictive for select
  using (bucket_id <> 'sticker' or public.sticker_upload_allowed(name));
drop policy if exists "GSRA Sticker nicht ändern (Sperre)" on storage.objects;
create policy "GSRA Sticker nicht ändern (Sperre)" on storage.objects
  as restrictive for update
  using (bucket_id <> 'sticker') with check (bucket_id <> 'sticker');
drop policy if exists "GSRA Sticker nicht löschen (Sperre)" on storage.objects;
create policy "GSRA Sticker nicht löschen (Sperre)" on storage.objects
  as restrictive for delete
  using (bucket_id <> 'sticker');

-- ---------------------------------------------------------
-- 3) Eigene Sticker und GIFs anlegen, sammeln, löschen
-- ---------------------------------------------------------
-- Schritt 1: Platz holen (Name der Datei). Schritt 2: hochladen. Schritt 3: sticker_fertig
create or replace function public.sticker_neu(_art text, _endung text, _breite integer, _hoehe integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _s  public.sticker%rowtype;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _art is null or _endung is null or (_art, _endung) not in (('sticker', 'webp'), ('sticker', 'png'), ('gif', 'mp4')) then
    raise exception 'Dieses Format wird nicht unterstützt.';
  end if;
  if _breite is null or _hoehe is null or _breite not between 32 and 1024 or _hoehe not between 32 and 1024 then raise exception 'Diese Bildgröße wird nicht unterstützt.'; end if;
  perform pg_advisory_xact_lock(hashtext('gsra-sticker'), hashtext(_me::text)); -- zwei Fenster gleichzeitig umgehen die Grenzen nicht
  if (select count(*) from public.sticker where owner_id = _me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Zu viele neue Sticker in kurzer Zeit. Bitte versuche es später noch einmal.';
  end if;
  if (select count(*) from public.sticker where owner_id = _me) >= 200 then
    raise exception 'Du hast schon sehr viele eigene Sticker. Lösche zuerst einen, den du nicht mehr brauchst.';
  end if;
  insert into public.sticker (owner_id, art, pfad, breite, hoehe)
  values (_me, _art, gen_random_uuid()::text || '.' || _endung, _breite, _hoehe)
  returning * into _s;
  return jsonb_build_object('id', _s.id, 'pfad', _s.pfad);
end;
$$;

-- Schritt 3: Die Datenbank sieht selbst nach, ob die Datei da ist und ob Größe und Typ stimmen
create or replace function public.sticker_fertig(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _s   public.sticker%rowtype;
  _m   jsonb;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _s from public.sticker where id = _id and owner_id = _me for update;
  if _s.id is null then raise exception 'Diesen Sticker gibt es nicht mehr.'; end if;
  if not _s.bereit then
    select coalesce(o.metadata, '{}'::jsonb) into _m from storage.objects o where o.bucket_id = 'sticker' and o.name = _s.pfad;
    if _m is null then raise exception 'Die Datei ist nicht angekommen. Bitte versuche es noch einmal.'; end if;
    if coalesce(_m ->> 'size', '') !~ '^[0-9]{1,9}$' or (_m ->> 'size')::integer not between 1 and (case _s.art when 'gif' then 2097152 else 409600 end)
       or coalesce(_m ->> 'mimetype', '') <> (case right(_s.pfad, 4) when 'webp' then 'image/webp' when '.png' then 'image/png' else 'video/mp4' end) then
      delete from public.sticker where id = _id;
      raise exception 'Diese Datei passt nicht. Bitte versuche es noch einmal.';
    end if;
    update public.sticker set bereit = true where id = _id;
  end if;
  insert into public.sticker_sammlung (user_id, sticker_id) values (_me, _id) on conflict (user_id, sticker_id) do update set used_at = now();
  return jsonb_build_object('id', _s.id, 'pfad', _s.pfad, 'art', _s.art, 'b', _s.breite, 'h', _s.hoehe, 'eigen', true);
end;
$$;

create or replace function public.sticker_liste()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'pfad', s.pfad, 'art', s.art, 'b', s.breite, 'h', s.hoehe, 'eigen', s.owner_id = auth.uid())
                            order by k.used_at desc, s.id), '[]'::jsonb)
    from public.sticker_sammlung k join public.sticker s on s.id = k.sticker_id
   where k.user_id = auth.uid() and s.bereit and not public.is_banned();
$$;

-- Aus einer Nachricht in die eigene Sammlung übernehmen
create or replace function public.sticker_merken(_message public.messages.id%type)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _id uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.nachricht_sichtbar(_message) then
    select s.id into _id from public.messages m join public.sticker s on s.id::text = m.sticker ->> 'id' where m.id = _message and s.bereit;
  end if;
  if _id is null then raise exception 'Diesen Sticker gibt es nicht mehr.'; end if;
  if (select count(*) from public.sticker_sammlung where user_id = _me) >= 400 then
    raise exception 'Deine Sammlung ist voll. Entferne zuerst einen Sticker, den du nicht mehr brauchst.';
  end if;
  insert into public.sticker_sammlung (user_id, sticker_id) values (_me, _id) on conflict (user_id, sticker_id) do update set used_at = now();
end;
$$;

-- _ueberall: nur eigene Sticker, oder Admins (dann mit Eintrag im Moderationsprotokoll)
create or replace function public.sticker_loeschen(_id uuid, _ueberall boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _owner uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not coalesce(_ueberall, false) then
    delete from public.sticker_sammlung where user_id = _me and sticker_id = _id;
    return;
  end if;
  select owner_id into _owner from public.sticker where id = _id;
  if _owner is null then return; end if;
  if _owner = _me then
    delete from public.sticker where id = _id;
  elsif public.is_site_admin() then
    perform set_config('gsra.sticker_sofort', '1', true);
    delete from public.sticker where id = _id;
    perform set_config('gsra.sticker_sofort', '', true);
    insert into public.moderation_log (actor_id, action, target_user, details) values (_me, 'sticker_entfernt', _owner, jsonb_build_object('sticker', _id));
  else
    raise exception 'Überall löschen kann nur, wer den Sticker gemacht hat.';
  end if;
end;
$$;

-- Gelöscht (auch zusammen mit dem Konto): in allen Chats ausblenden und die Datei zum Entfernen vormerken
create or replace function public.sticker_weg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.bereit then
    update public.messages set sticker = sticker || '{"weg": true}'::jsonb where sticker is not null and sticker ->> 'id' = old.id::text;
  end if;
  perform public.storage_cleanup_enqueue('sticker', old.pfad, 'Sticker gelöscht',
    case when not old.bereit or coalesce(current_setting('gsra.sticker_sofort', true), '') = '1' then now() else now() + interval '30 days' end);
  return null;
end;
$$;
drop trigger if exists gsra_sticker_weg on public.sticker;
create trigger gsra_sticker_weg after delete on public.sticker for each row execute function public.sticker_weg();

-- Täglich: abgebrochene Uploads nach einem Tag; Sticker, die niemand mehr sammelt und kein Chat mehr zeigt, nach 180 Tagen
create or replace function public.sticker_aufraeumen()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare _n integer;
begin
  delete from public.sticker s
   where s.id in (select x.id from public.sticker x
                   where (not x.bereit and x.created_at < now() - interval '1 day')
                      or (x.created_at < now() - interval '180 days'
                          and not exists (select 1 from public.sticker_sammlung k where k.sticker_id = x.id)
                          and not exists (select 1 from public.messages m where m.sticker is not null and m.sticker ->> 'id' = x.id::text))
                   limit 1000);
  get diagnostics _n = row_count;
  return _n;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-sticker-aufraeumen') then perform cron.unschedule('gsra-sticker-aufraeumen'); end if;
  perform cron.schedule('gsra-sticker-aufraeumen', '41 3 * * *', 'select public.sticker_aufraeumen()');
end $$;

-- ---------------------------------------------------------
-- 4) Sticker in Nachrichten
-- ---------------------------------------------------------
-- Vom Gerät kommt nur ein Verweis: {"gsra": "name"}, {"id": "…"} aus der eigenen Sammlung oder {"aus": "…"} beim
-- Weiterleiten. Adresse und Größe trägt die Datenbank selbst ein – niemand kann eine fremde Adresse unterschieben.
create or replace function public.sticker_pruefen(_s jsonb, _chat uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _aus public.messages.id%type;
  _t   public.sticker%rowtype;
begin
  if jsonb_typeof(_s) is distinct from 'object' then raise exception 'Dieser Sticker ist ungültig.'; end if;
  if _s ? 'gsra' then
    if coalesce(_s ->> 'gsra', '') !~ '^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$' then raise exception 'Dieser Sticker ist ungültig.'; end if;
    return jsonb_build_object('gsra', _s ->> 'gsra', 'art', 'sticker');
  end if;
  if _s ? 'aus' then
    begin
      _aus := _s ->> 'aus';
    exception when others then
      raise exception 'Dieser Sticker ist ungültig.';
    end;
    if public.nachricht_sichtbar(_aus) then
      select t.* into _t from public.messages m join public.sticker t on t.id::text = m.sticker ->> 'id' where m.id = _aus and t.bereit;
    end if;
  elsif coalesce(_s ->> 'id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select t.* into _t from public.sticker t join public.sticker_sammlung k on k.sticker_id = t.id and k.user_id = _me
     where t.id = (_s ->> 'id')::uuid and t.bereit;
  end if;
  if _t.id is null then raise exception 'Diesen Sticker gibt es nicht mehr.'; end if;
  -- Eigene Bilder brauchen in Gruppen dasselbe Recht wie andere Dateien; GSRA-Sticker gehen immer
  if public.group_rank_of(_chat, _me) between 0 and 99999 and not public.group_right_of(_chat, _me, 'dateien') then
    raise exception 'In dieser Gruppe darfst du keine Dateien senden.';
  end if;
  update public.sticker_sammlung set used_at = now() where user_id = _me and sticker_id = _t.id;
  return jsonb_build_object('id', _t.id, 'pfad', _t.pfad, 'art', _t.art, 'b', _t.breite, 'h', _t.hoehe);
end;
$$;

create or replace function public.messages_sticker_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.text is distinct from old.text and new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht',
                                                           'Diese Nachricht wurde von einem Gruppenadmin gelöscht') then
      new.sticker := null;
    elsif current_user = 'authenticated' and (new.sticker is distinct from old.sticker or (old.sticker is not null and new.text is distinct from old.text)) then
      raise exception 'Ein Sticker lässt sich nicht bearbeiten.';
    end if;
    return new;
  end if;
  if new.sticker is null then return new; end if;
  if new.umfrage is not null or (to_jsonb(new) ->> 'image_url') is not null or (to_jsonb(new) ->> 'audio_url') is not null or (to_jsonb(new) ->> 'file_path') is not null then
    raise exception 'Ein Sticker wird immer allein gesendet.';
  end if;
  new.sticker := public.sticker_pruefen(new.sticker, new.chat_id);
  new.text := case new.sticker ->> 'art' when 'gif' then '🎞️ GIF' else '🏁 Sticker' end; -- für Vorschau, Zitate und Meldungen
  return new;
end;
$$;
drop trigger if exists gsra_messages_sticker_guard on public.messages;
create trigger gsra_messages_sticker_guard before insert or update on public.messages for each row execute function public.messages_sticker_guard();

-- Beweissicherung: Der gelöschte Stand (messages_keep_history läuft vorher) bekommt den Sticker dazu
create or replace function public.messages_sticker_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.sticker is not null and (tg_op = 'DELETE' or new.sticker is null) then
    update public.message_history set sticker = old.sticker where message_id = old.id and sticker is null and changed_at = now();
  end if;
  return null;
end;
$$;
drop trigger if exists trg_messages_keep_history_sticker on public.messages;
create trigger trg_messages_keep_history_sticker after update or delete on public.messages for each row execute function public.messages_sticker_history();

-- Admins sehen bei Meldungen, welcher Sticker es war – auch wenn er inzwischen gelöscht ist
create or replace function public.admin_sticker(_messages text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _t   text;
  _id  public.messages.id%type;
  _s   jsonb;
  _aus jsonb := '{}'::jsonb;
begin
  if not public.is_site_admin() then raise exception 'Nur für Administratoren.'; end if;
  foreach _t in array coalesce(_messages[1:200], '{}') loop
    begin
      _id := _t;
    exception when others then
      continue;
    end;
    _s := coalesce((select m.sticker from public.messages m where m.id = _id),
                   (select h.sticker from public.message_history h where h.message_id = _id and h.sticker is not null order by h.changed_at desc limit 1));
    if _s is not null then
      _aus := _aus || jsonb_build_object(_t, _s || jsonb_build_object('da', exists (select 1 from public.sticker x where x.id::text = _s ->> 'id')));
    end if;
  end loop;
  return _aus;
end;
$$;

-- ---------------------------------------------------------
-- 5) Rechte der Funktionen
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'sticker_upload_allowed', 'sticker_neu', 'sticker_fertig', 'sticker_liste', 'sticker_merken', 'sticker_loeschen', 'sticker_weg', 'sticker_aufraeumen',
      'sticker_pruefen', 'messages_sticker_guard', 'messages_sticker_history', 'admin_sticker']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('sticker_weg', 'sticker_aufraeumen', 'messages_sticker_history') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- Die Speicherregel läuft auch für Gäste (sie bekommen immer „nein“)
grant execute on function public.sticker_upload_allowed(text) to anon;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Sticker und GIFs 080' as pruefung,
       case when to_regprocedure('public.sticker_neu(text, text, integer, integer)') is not null
             and to_regprocedure('public.sticker_fertig(uuid)') is not null
             and to_regprocedure('public.sticker_liste()') is not null
             and to_regprocedure('public.admin_sticker(text[])') is not null
             and (select count(*) from pg_trigger where tgname in ('gsra_messages_sticker_guard', 'trg_messages_keep_history_sticker', 'gsra_sticker_weg')) = 3
             and exists (select 1 from storage.buckets where id = 'sticker' and file_size_limit <= 2097152)
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Speicher: nur auf den eigenen Platz, nicht auflistbar, nicht änderbar',
       case when (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and permissive = 'RESTRICTIVE'
                    and policyname in ('GSRA Sticker nur auf eigenen Platz (Sperre)', 'GSRA Sticker nicht auflisten (Sperre)', 'GSRA Sticker nicht ändern (Sperre)', 'GSRA Sticker nicht löschen (Sperre)')) = 4
            then 'ja' else 'NEIN' end
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.sticker', 'select')
             and not has_table_privilege('authenticated', 'public.sticker_sammlung', 'insert')
             and not has_function_privilege('anon', 'public.sticker_neu(text, text, integer, integer)', 'execute')
             and not has_function_privilege('anon', 'public.sticker_liste()', 'execute')
             and not has_function_privilege('authenticated', 'public.sticker_aufraeumen()', 'execute')
            then 'ja' else 'NEIN' end;
