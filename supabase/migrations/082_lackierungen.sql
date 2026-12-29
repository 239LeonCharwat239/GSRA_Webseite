-- =========================================================
-- GSRA – 082: Lackierungen hochladen, ansehen und ins Spiel legen (Wunsch 29.12.)
-- =========================================================
--  * Jede Person kann Lackierungen hochladen (selbst gemacht oder mit Erlaubnis) und entscheiden: für alle oder nur für sich.
--  * Eine Lackierung besteht aus dem Bild für das Auto, auf Wunsch einer Glanz-Datei und bis zu drei Bildern aus dem Spiel.
--    Umgewandelt und ins Spiel gelegt wird sie auf dem eigenen PC (App: lackablage.rs, Webseite: src/lack-datei.ts).
--  * Hochladen geht nur auf Plätze, die die Datenbank vorher vergeben hat (lack_neu). Damit gelten die Grenzen immer:
--    12 neue je Stunde, je Datei höchstens 6 MB, je Person so viele wie in „gsra_werte“ eingestellt.
--  * Der Speicher ist über die genaue Adresse lesbar, sein Inhalt lässt sich aber nicht auflisten. Dateinamen sind
--    zufällig. Die Adresse einer Datei bekommt nur, wer angemeldet ist und die Lackierung sehen darf.
--  * Melden geht an die Verwaltung; gelöschte Dateien verschwinden 30 Tage später (Beweissicherung), bei Moderatoren sofort.
-- Voraussetzung: 081. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.lackierungen (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users(id) on delete cascade,
  simulation    text not null default 'iRacing' check (simulation in ('iRacing')),
  auto_ordner   text not null check (auto_ordner ~ '^[a-z0-9]([a-z0-9 _-]{0,58}[a-z0-9])?$'),   -- Ordner des Autos im Spiel
  auto_name     text not null check (char_length(auto_name) between 2 and 60),
  klasse        text not null check (klasse in ('formel', 'prototyp', 'gt', 'tourenwagen', 'cup', 'stockcar', 'rallye', 'kart', 'sonstige')),
  titel         text not null check (char_length(titel) between 3 and 60),
  beschreibung  text not null default '' check (char_length(beschreibung) <= 600),
  eigene_nummer boolean not null default false,        -- Startnummer ist schon im Bild
  kante         smallint not null check (kante in (1024, 2048)),
  pfad          text not null unique check (pfad ~ '^[0-9a-f-]{36}\.(webp|png)$'),
  glanz_pfad    text unique check (glanz_pfad ~ '^[0-9a-f-]{36}\.(webp|png)$'),
  vorschau_pfad text not null unique check (vorschau_pfad ~ '^[0-9a-f-]{36}\.jpg$'),
  bilder        text[] not null default '{}' check (cardinality(bilder) <= 3),
  oeffentlich   boolean not null default true,
  bereit        boolean not null default false,        -- erst true, wenn alle Dateien wirklich da sind und passen
  benutzt       integer not null default 0,            -- so viele Personen haben sie ins Spiel gelegt
  gemerkt       integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists lackierungen_owner_idx on public.lackierungen (owner_id, created_at desc);
create index if not exists lackierungen_neu_idx on public.lackierungen (created_at desc) where bereit and oeffentlich;
create index if not exists lackierungen_auto_idx on public.lackierungen (auto_ordner, created_at desc) where bereit and oeffentlich;

create table if not exists public.lack_merker (
  user_id    uuid not null references auth.users(id) on delete cascade,
  lack_id    uuid not null references public.lackierungen(id) on delete cascade,
  gemerkt    boolean not null default false,
  benutzt_am timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, lack_id)
);
create index if not exists lack_merker_lack_idx on public.lack_merker (lack_id);

do $$
declare t text;
begin
  foreach t in array array['lackierungen', 'lack_merker'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

insert into public.gsra_werte (name, zahl, notiz) values
  ('lack_frei', 10, 'So viele eigene Lackierungen je Person (Paddock)'),
  ('lack_abo', 80, 'So viele eigene Lackierungen je Person (Pole und Alliance)')
on conflict (name) do nothing;

-- ---------------------------------------------------------
-- 2) Speicher „lackierungen“
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lackierungen', 'lackierungen', true, 6291456, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

alter table public.storage_cleanup_queue drop constraint if exists storage_cleanup_queue_bucket_check;
alter table public.storage_cleanup_queue add constraint storage_cleanup_queue_bucket_check
  check (bucket in ('chat_attachments', 'avatars', 'marketplace', 'liveries', 'videos', 'sticker', 'lackierungen'));

-- Hochladen: nur auf die eigenen, frisch vergebenen Plätze
create or replace function public.lack_upload_allowed(_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and not public.is_banned() and exists (
    select 1 from public.lackierungen l
     where l.owner_id = auth.uid() and not l.bereit and l.created_at > now() - interval '30 minutes'
       and (_name in (l.pfad, l.vorschau_pfad) or _name = l.glanz_pfad or _name = any (l.bilder)));
$$;

drop policy if exists "GSRA Lackierungen hochladen" on storage.objects;
create policy "GSRA Lackierungen hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lackierungen' and public.lack_upload_allowed(name));
drop policy if exists "GSRA Lackierungen nur auf eigenen Platz (Sperre)" on storage.objects;
create policy "GSRA Lackierungen nur auf eigenen Platz (Sperre)" on storage.objects
  as restrictive for insert
  with check (bucket_id <> 'lackierungen' or public.lack_upload_allowed(name));
drop policy if exists "GSRA Lackierungen lesen" on storage.objects;
create policy "GSRA Lackierungen lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'lackierungen' and public.lack_upload_allowed(name));
drop policy if exists "GSRA Lackierungen nicht auflisten (Sperre)" on storage.objects;
create policy "GSRA Lackierungen nicht auflisten (Sperre)" on storage.objects
  as restrictive for select
  using (bucket_id <> 'lackierungen' or public.lack_upload_allowed(name));
drop policy if exists "GSRA Lackierungen nicht ändern (Sperre)" on storage.objects;
create policy "GSRA Lackierungen nicht ändern (Sperre)" on storage.objects
  as restrictive for update
  using (bucket_id <> 'lackierungen') with check (bucket_id <> 'lackierungen');
drop policy if exists "GSRA Lackierungen nicht löschen (Sperre)" on storage.objects;
create policy "GSRA Lackierungen nicht löschen (Sperre)" on storage.objects
  as restrictive for delete
  using (bucket_id <> 'lackierungen');

-- ---------------------------------------------------------
-- 3) Hochladen in drei Schritten: Plätze holen, Dateien senden, fertig melden
-- ---------------------------------------------------------
create or replace function public.lack_text(_t text, _max integer)
returns text
language sql
immutable
set search_path = public
as $$
  select left(trim(regexp_replace(coalesce(_t, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), _max);
$$;

-- _daten: {titel, beschreibung, auto_ordner, auto_name, klasse, eigene_nummer, kante, oeffentlich}
create or replace function public.lack_neu(_daten jsonb, _endung text, _glanz boolean, _bilder integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _l   public.lackierungen%rowtype;
  _max integer;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if jsonb_typeof(_daten) is distinct from 'object' then raise exception 'Die Angaben sind unvollständig.'; end if;
  if _endung is null or _endung not in ('webp', 'png') then raise exception 'Dieses Format wird nicht unterstützt.'; end if;
  if coalesce(_bilder, 0) not between 0 and 3 then raise exception 'Höchstens drei Bilder.'; end if;
  if char_length(public.lack_text(_daten ->> 'titel', 200)) not between 3 and 60 then raise exception 'Der Name braucht 3 bis 60 Zeichen.'; end if;
  if char_length(coalesce(_daten ->> 'beschreibung', '')) > 600 then raise exception 'Die Beschreibung darf höchstens 600 Zeichen haben.'; end if;
  if coalesce(_daten ->> 'auto_ordner', '') !~ '^[a-z0-9]([a-z0-9 _-]{0,58}[a-z0-9])?$' or char_length(public.lack_text(_daten ->> 'auto_name', 200)) not between 2 and 60 then
    raise exception 'Bitte wähle das Auto.';
  end if;
  if coalesce(_daten ->> 'klasse', '') not in ('formel', 'prototyp', 'gt', 'tourenwagen', 'cup', 'stockcar', 'rallye', 'kart', 'sonstige') then raise exception 'Bitte wähle das Auto.'; end if;
  if coalesce(_daten ->> 'kante', '') not in ('1024', '2048') then raise exception 'Die Lackierung muss 2048 × 2048 oder 1024 × 1024 Pixel groß sein.'; end if;
  perform pg_advisory_xact_lock(hashtext('gsra-lack'), hashtext(_me::text)); -- zwei Fenster gleichzeitig umgehen die Grenzen nicht
  if (select count(*) from public.lackierungen where owner_id = _me and created_at > now() - interval '1 hour') >= 12 then
    raise exception 'Zu viele neue Lackierungen in kurzer Zeit. Bitte versuche es später noch einmal.';
  end if;
  _max := case public.plan_of(_me) when 'paddock' then public.gsra_wert('lack_frei', 10) else public.gsra_wert('lack_abo', 80) end;
  if (select count(*) from public.lackierungen where owner_id = _me and (bereit or created_at > now() - interval '30 minutes')) >= _max then
    raise exception 'Deine Garage ist voll. Lösche zuerst eine Lackierung, die du nicht mehr brauchst.';
  end if;
  insert into public.lackierungen (owner_id, auto_ordner, auto_name, klasse, titel, beschreibung, eigene_nummer, kante, oeffentlich, pfad, glanz_pfad, vorschau_pfad, bilder)
  values (_me, _daten ->> 'auto_ordner', public.lack_text(_daten ->> 'auto_name', 60), _daten ->> 'klasse', public.lack_text(_daten ->> 'titel', 60),
          public.lack_text(_daten ->> 'beschreibung', 600), coalesce(_daten ->> 'eigene_nummer', '') = 'true', (_daten ->> 'kante')::smallint,
          coalesce(_daten ->> 'oeffentlich', 'true') = 'true', gen_random_uuid()::text || '.' || _endung,
          case when coalesce(_glanz, false) then gen_random_uuid()::text || '.' || _endung end, gen_random_uuid()::text || '.jpg',
          coalesce((select array_agg(gen_random_uuid()::text || '.jpg') from generate_series(1, coalesce(_bilder, 0))), '{}'))
  returning * into _l;
  return jsonb_build_object('id', _l.id, 'pfad', _l.pfad, 'glanz', _l.glanz_pfad, 'vorschau', _l.vorschau_pfad, 'bilder', to_jsonb(_l.bilder));
end;
$$;

-- Die Datenbank sieht selbst nach, ob jede Datei da ist und ob Größe und Typ stimmen
create or replace function public.lack_fertig(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _l  public.lackierungen%rowtype;
  _d  record;
  _m  jsonb;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _l from public.lackierungen where id = _id and owner_id = _me for update;
  if _l.id is null then raise exception 'Diese Lackierung gibt es nicht mehr.'; end if;
  if _l.bereit then return; end if;
  for _d in select p, g from (
      select _l.pfad as p, 6291456 as g union all select _l.glanz_pfad, 6291456 union all select _l.vorschau_pfad, 262144
      union all select unnest(_l.bilder), 1572864) x where p is not null loop
    _m := (select coalesce(o.metadata, '{}'::jsonb) from storage.objects o where o.bucket_id = 'lackierungen' and o.name = _d.p);
    if _m is null then raise exception 'Eine Datei ist nicht angekommen. Bitte versuche es noch einmal.'; end if;
    if coalesce(_m ->> 'size', '') !~ '^[0-9]{1,9}$' or (_m ->> 'size')::integer not between 1 and _d.g
       or coalesce(_m ->> 'mimetype', '') <> (case right(_d.p, 4) when 'webp' then 'image/webp' when '.png' then 'image/png' else 'image/jpeg' end) then
      raise exception 'Eine Datei passt nicht. Bitte versuche es noch einmal.';
    end if;
  end loop;
  update public.lackierungen set bereit = true where id = _id;
end;
$$;

create or replace function public.lack_aendern(_id uuid, _titel text, _beschreibung text, _oeffentlich boolean, _eigene_nummer boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if char_length(public.lack_text(_titel, 200)) not between 3 and 60 then raise exception 'Der Name braucht 3 bis 60 Zeichen.'; end if;
  if char_length(coalesce(_beschreibung, '')) > 600 then raise exception 'Die Beschreibung darf höchstens 600 Zeichen haben.'; end if;
  update public.lackierungen
     set titel = public.lack_text(_titel, 60), beschreibung = public.lack_text(_beschreibung, 600),
         oeffentlich = coalesce(_oeffentlich, oeffentlich), eigene_nummer = coalesce(_eigene_nummer, eigene_nummer), updated_at = now()
   where id = _id and owner_id = auth.uid() and bereit;
  if not found then raise exception 'Diese Lackierung gehört dir nicht.'; end if;
end;
$$;

create or replace function public.lack_loeschen(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _l  public.lackierungen%rowtype;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  select * into _l from public.lackierungen where id = _id;
  if _l.id is null then return; end if;
  if _l.owner_id = _me then
    delete from public.lackierungen where id = _id;
  elsif public.is_moderator() then
    perform set_config('gsra.lack_sofort', '1', true);
    delete from public.lackierungen where id = _id;
    perform set_config('gsra.lack_sofort', '', true);
    insert into public.moderation_log (actor_id, action, target_user, details)
    values (_me, 'lackierung_geloescht', _l.owner_id, jsonb_build_object('lackierung', _id, 'titel', _l.titel, 'auto', _l.auto_name));
  else
    raise exception 'Diese Lackierung gehört dir nicht.';
  end if;
end;
$$;

-- Gelöscht (auch zusammen mit dem Konto): alle Dateien zum Entfernen vormerken
create or replace function public.lack_weg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _p text;
begin
  foreach _p in array array_remove(array[old.pfad, old.glanz_pfad, old.vorschau_pfad] || old.bilder, null) loop
    perform public.storage_cleanup_enqueue('lackierungen', _p, 'Lackierung gelöscht',
      case when not old.bereit or coalesce(current_setting('gsra.lack_sofort', true), '') = '1' then now() else now() + interval '30 days' end);
  end loop;
  return null;
end;
$$;
drop trigger if exists gsra_lack_weg on public.lackierungen;
create trigger gsra_lack_weg after delete on public.lackierungen for each row execute function public.lack_weg();

-- Täglich: abgebrochene Uploads nach einem Tag
create or replace function public.lack_aufraeumen()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare _n integer;
begin
  delete from public.lackierungen where not bereit and created_at < now() - interval '1 day';
  get diagnostics _n = row_count;
  return _n;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if exists (select 1 from cron.job where jobname = 'gsra-lack-aufraeumen') then perform cron.unschedule('gsra-lack-aufraeumen'); end if;
  perform cron.schedule('gsra-lack-aufraeumen', '47 3 * * *', 'select public.lack_aufraeumen()');
end $$;

-- ---------------------------------------------------------
-- 4) Ansehen, merken, benutzen
-- ---------------------------------------------------------
-- Darf ich diese Lackierung sehen? Fremde nur öffentlich, nicht von Gesperrten und nicht bei gegenseitigem Blockieren
create or replace function public.lack_sichtbar(_l public.lackierungen)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _l.bereit and (_l.owner_id = auth.uid()
     or (_l.oeffentlich and not public.coaching_user_banned(_l.owner_id)
         and not exists (select 1 from public.user_blocks b where (b.blocker_id, b.blocked_id) in ((auth.uid(), _l.owner_id), (_l.owner_id, auth.uid())))));
$$;

create or replace function public.lack_json(_l public.lackierungen)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', _l.id, 'titel', _l.titel, 'beschreibung', _l.beschreibung, 'auto_ordner', _l.auto_ordner, 'auto_name', _l.auto_name, 'klasse', _l.klasse,
    'eigene_nummer', _l.eigene_nummer, 'kante', _l.kante, 'vorschau', _l.vorschau_pfad, 'bilder', to_jsonb(_l.bilder), 'oeffentlich', _l.oeffentlich,
    'benutzt', _l.benutzt, 'gemerkt', _l.gemerkt, 'am', _l.created_at, 'eigen', coalesce(_l.owner_id = auth.uid(), false),
    'ich_gemerkt', exists (select 1 from public.lack_merker m where m.user_id = auth.uid() and m.lack_id = _l.id and m.gemerkt),
    'person', jsonb_build_object('id', _l.owner_id, 'name', p.username, 'bild', p.avatar_url), 'pfad', _l.pfad, 'glanz', _l.glanz_pfad)
    from (select 1) x left join public.profiles p on p.id = _l.owner_id;
$$;

-- _art: 'alle' | 'meine' | 'gemerkt'; _sort: 'neu' | 'beliebt'
create or replace function public.lack_liste(_art text default 'alle', _suche text default '', _auto text default '', _klasse text default '', _sort text default 'neu', _ab integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _such text := '%' || replace(replace(replace(left(trim(coalesce(_suche, '')), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  _aus  jsonb;
begin
  if coalesce(_art, '') not in ('alle', 'meine', 'gemerkt') then _art := 'alle'; end if;
  if _me is null then return '{"liste": [], "mehr": false}'::jsonb; end if;
  with treffer as (
    select l from public.lackierungen l left join public.profiles p on p.id = l.owner_id
     where l.bereit and public.lack_sichtbar(l)
       and (case _art when 'meine' then l.owner_id = _me
                      when 'gemerkt' then exists (select 1 from public.lack_merker m where m.user_id = _me and m.lack_id = l.id and m.gemerkt)
                      else l.oeffentlich end)
       and (coalesce(_auto, '') = '' or l.auto_ordner = _auto)
       and (coalesce(_klasse, '') = '' or l.klasse = _klasse)
       and (_such = '%%' or l.titel ilike _such or l.auto_name ilike _such or coalesce(p.username, '') ilike _such)
     order by case when _sort = 'beliebt' then l.benutzt + 2 * l.gemerkt else 0 end desc, l.created_at desc, l.id
     offset least(greatest(coalesce(_ab, 0), 0), 2400) limit 25
  ), nummer as (select l, row_number() over () as nr from treffer)
  select jsonb_build_object('liste', coalesce(jsonb_agg(public.lack_json(l) order by nr) filter (where nr <= 24), '[]'::jsonb), 'mehr', count(*) > 24) into _aus from nummer;
  return _aus;
end;
$$;

create or replace function public.lack_eine(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.lack_json(l) from public.lackierungen l where l.id = _id and public.lack_sichtbar(l);
$$;

create or replace function public.lack_merken(_id uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _me uuid := auth.uid();
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if not exists (select 1 from public.lackierungen l where l.id = _id and public.lack_sichtbar(l)) then raise exception 'Diese Lackierung gibt es nicht mehr.'; end if;
  if coalesce(_an, false) and (select count(*) from public.lack_merker where user_id = _me and gemerkt) >= 500 then raise exception 'Du hast dir schon sehr viele gemerkt. Entferne zuerst eine.'; end if;
  insert into public.lack_merker (user_id, lack_id, gemerkt) values (_me, _id, coalesce(_an, false))
  on conflict (user_id, lack_id) do update set gemerkt = excluded.gemerkt;
end;
$$;

-- Ins Spiel gelegt (zählt je Person einmal, die eigene nicht)
create or replace function public.lack_benutzt(_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _me uuid := auth.uid();
begin
  if _me is null or public.is_banned() then return; end if;
  if not exists (select 1 from public.lackierungen l where l.id = _id and l.owner_id <> _me and public.lack_sichtbar(l)) then return; end if;
  insert into public.lack_merker (user_id, lack_id, benutzt_am) values (_me, _id, now())
  on conflict (user_id, lack_id) do update set benutzt_am = now();
end;
$$;

create or replace function public.lack_zaehlen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _g integer := 0;
  _b integer := 0;
begin
  if tg_op <> 'DELETE' then _g := new.gemerkt::integer; _b := (new.benutzt_am is not null)::integer; end if;
  if tg_op <> 'INSERT' then _g := _g - old.gemerkt::integer; _b := _b - (old.benutzt_am is not null)::integer; end if;
  if _g <> 0 or _b <> 0 then
    update public.lackierungen set gemerkt = greatest(0, gemerkt + _g), benutzt = greatest(0, benutzt + _b)
     where id = case when tg_op = 'DELETE' then old.lack_id else new.lack_id end;
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_lack_zaehlen on public.lack_merker;
create trigger gsra_lack_zaehlen after insert or update or delete on public.lack_merker for each row execute function public.lack_zaehlen();

-- ---------------------------------------------------------
-- 5) Melden (erscheint in der Verwaltung, mit Kopie der Angaben)
-- ---------------------------------------------------------
create or replace function public.lack_melden(_id uuid, _grund text, _details text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _l  public.lackierungen%rowtype;
  _r  uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if coalesce(trim(_grund), '') = '' then raise exception 'Bitte wähle einen Grund.'; end if;
  select l.* into _l from public.lackierungen l where l.id = _id and public.lack_sichtbar(l);
  if _l.id is null then raise exception 'Diese Lackierung gibt es nicht mehr.'; end if;
  if _l.owner_id = _me then raise exception 'Deine eigene Lackierung kannst du nicht melden.'; end if;
  if exists (select 1 from public.reports r where r.reporter_id = _me and r.scope = 'lackierung' and r.status = 'offen' and r.context ->> 'lack_id' = _id::text) then
    raise exception 'Du hast diese Lackierung bereits gemeldet. Das GSRA-Team prüft es.';
  end if;
  if (select count(*) from public.reports where reporter_id = _me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Du hast in kurzer Zeit sehr viele Meldungen gesendet. Bitte versuche es später erneut.';
  end if;
  insert into public.reports (reporter_id, reported_id, scope, whole_chat, reason, details, context)
  values (_me, _l.owner_id, 'lackierung', false, left(trim(_grund), 80), nullif(left(trim(coalesce(_details, '')), 1000), ''),
          jsonb_build_object('lack_id', _l.id, 'titel', _l.titel, 'beschreibung', _l.beschreibung, 'auto', _l.auto_name, 'vorschau', _l.vorschau_pfad,
                             'bilder', to_jsonb(_l.bilder), 'am', _l.created_at))
  returning id into _r;
  return _r;
end;
$$;

-- ---------------------------------------------------------
-- 6) Rechte der Funktionen
-- ---------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'lack_upload_allowed', 'lack_text', 'lack_neu', 'lack_fertig', 'lack_aendern', 'lack_loeschen', 'lack_weg', 'lack_aufraeumen', 'lack_sichtbar', 'lack_json',
      'lack_liste', 'lack_eine', 'lack_merken', 'lack_benutzt', 'lack_zaehlen', 'lack_melden']) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('lack_text', 'lack_weg', 'lack_aufraeumen', 'lack_sichtbar', 'lack_json', 'lack_zaehlen') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- Die Speicherregel läuft auch für Gäste (sie bekommen immer „nein“)
grant execute on function public.lack_upload_allowed(text) to anon;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Lackierungen 082' as pruefung,
       case when to_regprocedure('public.lack_neu(jsonb, text, boolean, integer)') is not null
             and to_regprocedure('public.lack_fertig(uuid)') is not null
             and to_regprocedure('public.lack_liste(text, text, text, text, text, integer)') is not null
             and to_regprocedure('public.lack_melden(uuid, text, text)') is not null
             and (select count(*) from pg_trigger where tgname in ('gsra_lack_weg', 'gsra_lack_zaehlen')) = 2
             and exists (select 1 from storage.buckets where id = 'lackierungen' and file_size_limit <= 6291456)
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Speicher: nur auf den eigenen Platz, nicht auflistbar, nicht änderbar',
       case when (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and permissive = 'RESTRICTIVE'
                    and policyname in ('GSRA Lackierungen nur auf eigenen Platz (Sperre)', 'GSRA Lackierungen nicht auflisten (Sperre)',
                                       'GSRA Lackierungen nicht ändern (Sperre)', 'GSRA Lackierungen nicht löschen (Sperre)')) = 4
            then 'ja' else 'NEIN' end
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.lackierungen', 'select')
             and not has_table_privilege('authenticated', 'public.lack_merker', 'insert')
             and not has_function_privilege('anon', 'public.lack_neu(jsonb, text, boolean, integer)', 'execute')
             and not has_function_privilege('anon', 'public.lack_melden(uuid, text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.lack_aufraeumen()', 'execute')
             and not has_function_privilege('anon', 'public.lack_liste(text, text, text, text, text, integer)', 'execute')
            then 'ja' else 'NEIN' end;
