-- =========================================================
-- GSRA – 090: Sicherheit – echte Absender, eigene Adressen, feste Zeiten, Größengrenzen (Prüfung vom 31.12.)
-- =========================================================
--  D1  Nachrichten nur im eigenen Namen; keine Reaktionen anderer beim Anlegen; Zitate nur aus demselben Chat
--  D2  Setup-Dateien nur aus dem eigenen Ordner der GSRA (vorher konnte ein Download auf eine fremde Seite zeigen)
--  D3  Direktchats haben keinen Namen und kein Bild (vorher konnte sich jemand als „GSRA Support“ ausgeben)
--  D4  Zeitpunkte setzt die Datenbank (Limits gegen Spam und die Reihenfolge im Marktplatz ließen sich umgehen)
--  D5  Kosten des Renningenieurs trägt nur noch der Server nach
--  D6  Moderation öffnet Chat-Dateien nur, wenn sie zu einer Meldung gehören
--  D7  Bilder und Sprachnachrichten nur aus dem eigenen Speicher (fremde Server sahen sonst, wer das Bild anschaut)
--  D8  Größengrenzen für Texte und Mengengrenzen für den Speicher
--  D9  Bilder nur in den eigenen Ordner, nichts von gesperrten Konten, bei Setups nur Setup-Dateien und Bilder
--  D10 Benutzernamen ohne unsichtbare Zeichen und ohne gemischte Alphabete; GSRA-Namen auch bei der Anmeldung geschützt
--  D11 An fremden Nachrichten lässt sich nur die eigene Reaktion ändern
--  D12 Gäste haben keine Schreibrechte auf Tabellen mehr
--  S1  Ein altes, beendetes Abo überschreibt kein neueres laufendes (Meldungen des Bezahldienstes kommen auch verspätet)
-- Alles greift zusätzlich zu den vorhandenen Regeln: „restrictive“-Regeln und Auslöser gelten auch dann, wenn in der echten
-- Datenbank noch alte, offene Regeln stehen. Bestehende Zeilen bleiben, wie sie sind; geprüft wird nur, was neu ist oder sich ändert.
-- Braucht 079 und 083; läuft mit und ohne 085, 086, 089. Darf mehrfach laufen.
-- Vorher die Funktion „renningenieur“ neu hochladen, sonst werden KI-Kosten bis dahin nur geschätzt.
-- =========================================================

-- ---------------------------------------------------------
-- 1) Hilfen
-- ---------------------------------------------------------
-- Pfad einer Datei im öffentlichen Teil des eigenen Speichers; null = fremde oder unsaubere Adresse
create or replace function public.gsra_speicher_pfad(_url text, _bucket text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case when char_length(_url) <= 1000 and position('..' in _url) = 0
              then substring(_url from '^https://mqqyvpmddaastacldbyy\.supabase\.co/storage/v1/object/public/' || _bucket || '/([^?#,\s\\<>"'']+)$') end;
$$;

-- Unsichtbare Zeichen und Zeichen, die die Leserichtung drehen, entfernen; jede Art Leerraum wird ein Leerzeichen
create or replace function public.gsra_name_sauber(_t text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select btrim(regexp_replace(regexp_replace(_t,
    '[\u0001-\u0008\u000E-\u001F\u007F-\u0084\u0086-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB]', '', 'g'),
    '[\s\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\u3000]+', ' ', 'g'));
$$;

-- Wirkt der Name wie einer des GSRA-Teams, oder mischt er Alphabete, um einen anderen nachzuahmen?
create or replace function public.gsra_name_problem(_t text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when regexp_replace(coalesce(_t, ''), '[_.–-]+', ' ', 'g') ~* '\m(admin|administrator|moderator|gsra|support|system|gsra(team|support|admin|official|mod|moderation|hilfe))\M'
      then 'Dieser Benutzername ist für das GSRA-Team reserviert.'
    when _t ~ '[A-Za-z]' and _t ~ '[\u0370-\u03FF\u0400-\u052F]'
      then 'Bitte mische im Benutzernamen keine lateinischen mit griechischen oder kyrillischen Buchstaben.'
  end;
$$;

-- Wie viele Dateien darf ein Ordner aufnehmen? Großzügig – hält nur Leute auf, die den Speicher vollschreiben
create or replace function public.speicher_menge_ok(_bucket text, _name text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  _teile  text[] := string_to_array(coalesce(_name, ''), '/');
  _ordner text;
  _tag    integer := case _bucket when 'avatars' then 80 when 'marketplace' then 1000 when 'setups' then 500 when 'setups-pro' then 500 when 'liveries' then 300 when 'videos' then 100 end;
  _gesamt integer := case _bucket when 'avatars' then 2000 when 'videos' then 5000 else 20000 end;
begin
  if auth.uid() is null then return false; end if;
  if _tag is null then return true; end if;
  _ordner := case when _teile[1] = 'foren' then 'foren/' || coalesce(_teile[2], '') else _teile[1] end || '/';
  return (select count(*) from storage.objects o where o.bucket_id = _bucket and starts_with(o.name, _ordner) and o.created_at > now() - interval '1 day') < _tag
     and (select count(*) from storage.objects o where o.bucket_id = _bucket and starts_with(o.name, _ordner)) < _gesamt;
end;
$$;

-- ---------------------------------------------------------
-- 2) Nachrichten (D1, D4, D7, D8, D11)
-- ---------------------------------------------------------
-- Ohne Besitzerrechte: current_user zeigt, ob jemand direkt schreibt oder eine geprüfte Funktion
create or replace function public.messages_sicherheit()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  _u        text;
  _pfad     text;
  _neu      boolean := tg_op = 'INSERT';
  _geloescht boolean := new.text in ('Du hast diese Nachricht gelöscht', 'Diese Nachricht wurde gelöscht', 'Diese Nachricht wurde von einem Gruppenadmin gelöscht');
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;

  if _neu then
    if auth.uid() is null or new.sender_id is distinct from auth.uid() then
      raise exception 'Nachrichten kannst du nur in deinem eigenen Namen senden.';
    end if;
    new.created_at := now();
    new.reactions := '{}'::jsonb;
    new.last_reaction_user := null;
    new.last_reaction_emoji := null;
    new.last_reaction_at := null;
    new.is_edited := false;
    new.edit_count := 0;
    new.edited_at := null;
    if new.reply_to is not null and not exists (select 1 from public.messages m where m.id = new.reply_to and m.chat_id = new.chat_id) then
      new.reply_to := null;
    end if;
  else
    if new.last_reaction_at is distinct from old.last_reaction_at and new.last_reaction_at is not null then new.last_reaction_at := now(); end if;
    if new.edited_at is distinct from old.edited_at and new.edited_at > now() then new.edited_at := now(); end if;
    if old.sender_id is distinct from auth.uid() then
      -- Löschen für alle prüft messages_guard_changes; sonst bleibt an fremden Nachrichten nur die eigene Reaktion
      if not (_geloescht and new.text is distinct from old.text)
         and (new.file_path is distinct from old.file_path or new.file_name is distinct from old.file_name or new.file_meta is distinct from old.file_meta
              or new.reply_to is distinct from old.reply_to) then
        raise exception 'Fremde Nachrichten kannst du nicht bearbeiten, nur mit einer Reaktion versehen.';
      end if;
      return new;
    end if;
    -- Wer seinen Text ändert, kann das nicht verbergen
    if new.text is distinct from old.text and not _geloescht then new.is_edited := true; end if;
    if new.reply_to is distinct from old.reply_to and new.reply_to is not null then new.reply_to := old.reply_to; end if;
  end if;

  if char_length(new.text) > 20000 and (_neu or new.text is distinct from old.text) then
    raise exception 'Zu lang: Eine Nachricht darf höchstens 20.000 Zeichen haben.';
  end if;
  if char_length(new.transcript) > 100000 and (_neu or new.transcript is distinct from old.transcript) then
    raise exception 'Zu lang: Der Text zur Sprachnachricht ist zu groß.';
  end if;
  if new.voice_waveform is not null and (_neu or new.voice_waveform is distinct from old.voice_waveform)
     and (jsonb_typeof(new.voice_waveform) <> 'array' or octet_length(new.voice_waveform::text) > 20000) then
    raise exception 'Diese Sprachnachricht ist ungültig.';
  end if;

  -- Dateien: nur aus dem eigenen Ordner dieses Chats
  if new.image_url is not null and (_neu or new.image_url is distinct from old.image_url) then
    if char_length(new.image_url) > 40000 then raise exception 'Zu viele Dateien in einer Nachricht. Bitte teile sie auf.'; end if;
    foreach _u in array string_to_array(new.image_url, ',') loop
      if btrim(_u) = '' then continue; end if;
      _pfad := public.gsra_speicher_pfad(btrim(_u), 'chat_attachments');
      if _pfad is null or not starts_with(_pfad, new.chat_id::text || '/' || new.sender_id::text || '/') then
        raise exception 'Dateien müssen direkt im Chat hochgeladen werden.';
      end if;
    end loop;
  end if;
  if new.audio_url is not null and (_neu or new.audio_url is distinct from old.audio_url) then
    _pfad := public.gsra_speicher_pfad(new.audio_url, 'chat_attachments');
    if _pfad is null or not starts_with(_pfad, new.chat_id::text || '/' || new.sender_id::text || '/') then
      raise exception 'Dateien müssen direkt im Chat hochgeladen werden.';
    end if;
  end if;
  return new;
end;
$$;

-- Auslöser laufen in der Reihenfolge ihrer Namen: „gsra_a_…“ kommt vor allen anderen
drop trigger if exists gsra_a_sicherheit on public.messages;
create trigger gsra_a_sicherheit before insert or update on public.messages for each row execute function public.messages_sicherheit();

drop policy if exists "GSRA: Nachrichten nur im eigenen Namen" on public.messages;
create policy "GSRA: Nachrichten nur im eigenen Namen" on public.messages as restrictive for insert to authenticated
  with check (sender_id = (select auth.uid()));
drop policy if exists "GSRA: Nachrichten nur in eigenen Chats ändern" on public.messages;
create policy "GSRA: Nachrichten nur in eigenen Chats ändern" on public.messages as restrictive for update to authenticated
  using (public.is_chat_participant(chat_id)) with check (public.is_chat_participant(chat_id));

-- ---------------------------------------------------------
-- 3) Chats (D3, D4, D7, D8)
-- ---------------------------------------------------------
create or replace function public.chats_sicherheit()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare _neu boolean := tg_op = 'INSERT';
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;

  if _neu then
    new.created_at := now();
    new.kanal_stand := null;
  else
    new.created_at := old.created_at;
    new.kanal_stand := old.kanal_stand;
  end if;

  if new.user1_id is distinct from new.user2_id then
    if _neu then
      new.title := null; new.description := null; new.image_url := null; new.is_public := false;
    elsif new.title is distinct from old.title or new.description is distinct from old.description
          or new.image_url is distinct from old.image_url or new.is_public is distinct from old.is_public then
      raise exception 'Ein Direktchat hat keinen eigenen Namen und kein eigenes Bild.';
    end if;
    return new;
  end if;
  if not _neu and old.title is null and (new.title is not null or new.is_public or new.image_url is not null or new.description is not null) then
    raise exception 'Deine Notizen bleiben Notizen – für eine Gruppe lege eine neue an.';
  end if;

  if new.title is not null and (_neu or new.title is distinct from old.title) then
    new.title := public.gsra_name_sauber(new.title);
    if new.title = '' then raise exception 'Bitte gib der Gruppe einen Namen.'; end if;
    if char_length(new.title) > 100 then raise exception 'Zu lang: Der Name der Gruppe darf höchstens 100 Zeichen haben.'; end if;
  end if;
  if char_length(new.description) > 2000 and (_neu or new.description is distinct from old.description) then
    raise exception 'Zu lang: Die Beschreibung darf höchstens 2.000 Zeichen haben.';
  end if;
  if new.image_url is not null and (_neu or new.image_url is distinct from old.image_url)
     and coalesce(starts_with(public.gsra_speicher_pfad(new.image_url, 'avatars'), 'foren/' || new.id::text || '/'), false) is not true then
    raise exception 'Das Bild muss über die Gruppeninfo hochgeladen werden.';
  end if;
  return new;
end;
$$;

drop trigger if exists gsra_a_sicherheit on public.chats;
create trigger gsra_a_sicherheit before insert or update on public.chats for each row execute function public.chats_sicherheit();

drop policy if exists "GSRA: Chats nur als Teilnehmer ändern" on public.chats;
create policy "GSRA: Chats nur als Teilnehmer ändern" on public.chats as restrictive for update to authenticated
  using (public.is_chat_participant(id)) with check (public.is_chat_participant(id));

-- ---------------------------------------------------------
-- 4) Profile (D7, D8, D10)
-- ---------------------------------------------------------
create or replace function public.profiles_sicherheit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _neu     boolean := tg_op = 'INSERT';
  _person  boolean := auth.uid() is not null and not public.is_site_admin();
  _problem text;
begin
  -- Gilt für alle, auch für das Anlegen bei der Registrierung
  if new.username is not null and (_neu or new.username is distinct from old.username) then
    new.username := public.gsra_name_sauber(new.username);
    _problem := public.gsra_name_problem(new.username);
    if _neu then
      -- Registrierung an der Webseite vorbei: Das Konto entsteht trotzdem, nur nicht mit diesem Namen
      if (_person or session_user = 'supabase_auth_admin') and (_problem is not null or char_length(new.username) > 40)
         and not exists (select 1 from public.profiles p where p.id = new.id) then
        new.username := 'Fahrer-' || left(md5(new.id::text), 12); -- aus der ganzen Kennung, damit kein Name doppelt entsteht
      end if;
    elsif _person and _problem is not null then
      raise exception '%', _problem;
    end if;
  end if;
  if not _person then return new; end if;

  if new.avatar_url is not null and (_neu or new.avatar_url is distinct from old.avatar_url)
     and coalesce(starts_with(public.gsra_speicher_pfad(new.avatar_url, 'avatars'), new.id::text || '/'), false) is not true then
    raise exception 'Das Profilbild muss über dein Dashboard hochgeladen werden.';
  end if;
  if char_length(new.full_name) > 120 and (_neu or new.full_name is distinct from old.full_name) then
    raise exception 'Zu lang: Der Name darf höchstens 120 Zeichen haben.';
  end if;
  if (_neu or new.social_links is distinct from old.social_links) and jsonb_typeof(new.social_links) = 'array'
     and exists (select 1 from jsonb_array_elements(new.social_links) l
                  where jsonb_typeof(l) <> 'string' or char_length(l #>> '{}') > 300 or (l #>> '{}') !~* '^https?://[^\s<>"''\\]+$') then
    raise exception 'Bitte gib gültige Links ein, die mit https:// beginnen.';
  end if;
  return new;
end;
$$;

drop trigger if exists gsra_a_sicherheit on public.profiles;
create trigger gsra_a_sicherheit before insert or update on public.profiles for each row execute function public.profiles_sicherheit();

drop policy if exists "GSRA: Profile nicht mit gesperrtem Konto ändern" on public.profiles;
create policy "GSRA: Profile nicht mit gesperrtem Konto ändern" on public.profiles as restrictive for update to authenticated
  using (not (select public.is_banned()));

create or replace function public.username_available(_name text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select public.gsra_name_problem(public.gsra_name_sauber(_name)) is null
     and not exists (select 1 from public.profiles p where lower(btrim(p.username)) = lower(public.gsra_name_sauber(_name)));
$$;

-- ---------------------------------------------------------
-- 5) Marktplatz (D4, D7, D8)
-- ---------------------------------------------------------
create or replace function public.marketplace_sicherheit()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  _neu  boolean := tg_op = 'INSERT';
  _u    text;
  _pfad text;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;

  if _neu then
    new.created_at := now();
    new.status_changed_at := null;
    new.seller_name := coalesce((select nullif(btrim(p.username), '') from public.profiles p where p.id = new.user_id), 'GSRA-Mitglied');
  else
    new.created_at := old.created_at;
    new.status_changed_at := old.status_changed_at; -- marketplace_rules trägt einen echten Wechsel danach ein
    new.seller_name := old.seller_name;
  end if;

  if char_length(new.title) > 150 and (_neu or new.title is distinct from old.title) then raise exception 'Zu lang: Der Titel darf höchstens 150 Zeichen haben.'; end if;
  if char_length(new.description) > 10000 and (_neu or new.description is distinct from old.description) then raise exception 'Zu lang: Die Beschreibung darf höchstens 10.000 Zeichen haben.'; end if;
  if char_length(new.location) > 200 and (_neu or new.location is distinct from old.location) then raise exception 'Zu lang: Der Ort darf höchstens 200 Zeichen haben.'; end if;
  if greatest(char_length(new.category), char_length(new.subcategory), char_length(new.condition), char_length(new.manufacturer), char_length(new.model)) > 150
     and (_neu or (new.category, new.subcategory, new.condition, new.manufacturer, new.model) is distinct from (old.category, old.subcategory, old.condition, old.manufacturer, old.model)) then
    raise exception 'Zu lang: Bitte kürze Kategorie, Zustand, Hersteller oder Modell.';
  end if;
  if new.price is not null and (_neu or new.price is distinct from old.price) and (new.price = 'NaN'::numeric or new.price < 0 or new.price > 10000000) then
    raise exception 'Bitte gib einen gültigen Preis ein.';
  end if;

  if new.images is not null and (_neu or new.images is distinct from old.images) then
    if cardinality(new.images) > 20 then raise exception 'Zu viele Bilder in einem Inserat.'; end if;
    foreach _u in array new.images loop
      if not _neu and _u = any (coalesce(old.images, '{}')) then continue; end if; -- Bisheriges bleibt
      _pfad := public.gsra_speicher_pfad(_u, 'marketplace');
      if _pfad is null or not (starts_with(_pfad, new.user_id::text || '/') or starts_with(_pfad, auth.uid()::text || '/')) then
        raise exception 'Bilder müssen direkt im Inserat hochgeladen werden.';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists gsra_a_sicherheit on public.marketplace;
create trigger gsra_a_sicherheit before insert or update on public.marketplace for each row execute function public.marketplace_sicherheit();

-- ---------------------------------------------------------
-- 6) Setups (D2, D4, D8)
-- ---------------------------------------------------------
create or replace function public.setups_sicherheit()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  _neu  boolean := tg_op = 'INSERT';
  _pfad text;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  new.created_at := case when _neu then now() else old.created_at end;

  if new.file_name is not null and (_neu or new.file_name is distinct from old.file_name)
     and (char_length(new.file_name) > 200 or new.file_name ~ '[/\\]' or new.file_name is distinct from public.gsra_name_sauber(new.file_name)) then
    new.file_name := right(regexp_replace(public.gsra_name_sauber(new.file_name), '[/\\]', '_', 'g'), 200);
  end if;
  if new.file_url is not null and (_neu or new.file_url is distinct from old.file_url or new.file_name is distinct from old.file_name) then
    _pfad := public.gsra_speicher_pfad(new.file_url, 'setups');
    if _pfad is null or not starts_with(_pfad, new.uploader_id::text || '/') then
      raise exception 'Die Setup-Datei muss über den Setup Hub hochgeladen werden.';
    end if;
    -- Angezeigter Name und echte Datei müssen dieselbe Art sein
    if lower(substring(_pfad from '\.([A-Za-z0-9]{1,8})$')) is distinct from lower(substring(new.file_name from '\.([A-Za-z0-9]{1,8})$')) then
      raise exception 'Der Dateiname passt nicht zur hochgeladenen Datei.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists gsra_a_sicherheit on public.setups;
create trigger gsra_a_sicherheit before insert or update on public.setups for each row execute function public.setups_sicherheit();

create or replace function public.setup_contents_sicherheit()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  _neu    boolean := tg_op = 'INSERT';
  _ordner text;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  _ordner := (select s.uploader_id::text from public.setups s where s.id = new.setup_id) || '/';
  if char_length(new.manual_values) > 20000 and (_neu or new.manual_values is distinct from old.manual_values) then
    raise exception 'Zu lang: Die Werte dürfen höchstens 20.000 Zeichen haben.';
  end if;
  if _neu or new.screenshots is distinct from old.screenshots then
    if cardinality(new.screenshots) > 10 then raise exception 'Zu viele Bilder in einem Setup.'; end if;
    if exists (select 1 from unnest(new.screenshots) p where p is null or char_length(p) > 400 or starts_with(p, _ordner) is not true or p ~ '\.\.|[\s\\?#<>"'']') then
      raise exception 'Bilder müssen direkt im Setup Hub hochgeladen werden.';
    end if;
  end if;
  if new.pro_file_path is not null and (_neu or new.pro_file_path is distinct from old.pro_file_path)
     and (char_length(new.pro_file_path) > 400 or starts_with(new.pro_file_path, _ordner) is not true or new.pro_file_path ~ '\.\.|[\s\\?#<>"'']') then
    raise exception 'Die Setup-Datei muss über den Setup Hub hochgeladen werden.';
  end if;
  return new;
end;
$$;

drop trigger if exists gsra_a_sicherheit on public.setup_contents;
create trigger gsra_a_sicherheit before insert or update on public.setup_contents for each row execute function public.setup_contents_sicherheit();

drop policy if exists "GSRA: Setup-Inhalte nicht mit gesperrtem Konto" on public.setup_contents;
create policy "GSRA: Setup-Inhalte nicht mit gesperrtem Konto" on public.setup_contents as restrictive for all to authenticated
  using (not (select public.is_banned())) with check (not (select public.is_banned()));

-- ---------------------------------------------------------
-- 7) Renningenieur: Kosten nur vom Server (D5)
-- ---------------------------------------------------------
-- Vorher rief die Funktion mit der Anmeldung der Person auf – die konnte dasselbe selbst tun: eigene Anfragen mit 0 abrechnen
-- oder mit erfundenen 50 Cent den gemeinsamen Tagesbetrag aller kostenlosen Konten leeren.
create or replace function public.race_engineer_kosten(_user uuid, _art text, _usd numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _z   record;
  _neu numeric;
begin
  if _user is null or _usd is null or _usd < 0 or _usd = 'NaN'::numeric then raise exception 'Ungültiger Betrag.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-renningenieur:' || _user::text, 0));
  -- älteste offene Anfrage dieser Art: Antworten kommen in der Reihenfolge der Fragen
  select id, usd into _z from public.race_engineer_usage
   where user_id = _user and art = _art and not abgerechnet and created_at > now() - interval '3 minutes'
   order by created_at, id limit 1 for update;
  if _z.id is null then return; end if;
  _neu := least(_usd, 0.5);
  update public.race_engineer_usage set abgerechnet = true, usd = greatest(usd, _neu) where id = _z.id;
  if _neu > _z.usd then
    perform public.race_engineer_buchen(_user, _neu - _z.usd, public.race_engineer_plan(_user));
  end if;
end;
$$;

-- Wie in 011, dazu die Sperre gegen verspätete Meldungen zu einem älteren Abo (S1)
create or replace function public.stripe_sync_subscription(_subscription_id text, _kind text, _user uuid, _customer_id text,
                                                           _status text, _period_end timestamptz, _cancel_at_period_end boolean)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _t      record;
  _laeuft constant text[] := array['active', 'trialing', 'past_due'];
begin
  if _customer_id is not null and _user is not null then
    insert into public.billing_customers (user_id, stripe_customer_id) values (_user, _customer_id)
    on conflict (user_id) do update set stripe_customer_id = excluded.stripe_customer_id;
  end if;

  if _kind = 'pole' then
    insert into public.user_plans (user_id, plan, status, stripe_subscription_id, current_period_end, cancel_at_period_end, updated_at)
    values (_user, 'pole', _status, _subscription_id, _period_end, coalesce(_cancel_at_period_end, false), now())
    on conflict (user_id) do update set status = excluded.status, stripe_subscription_id = excluded.stripe_subscription_id,
      current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now()
    where user_plans.stripe_subscription_id is not distinct from excluded.stripe_subscription_id
       or user_plans.stripe_subscription_id is null or user_plans.status <> all (_laeuft) or excluded.status = any (_laeuft);
    if not found then return 'älteres Abo – nichts geändert'; end if;
    return 'pole ' || _status;
  elsif _kind = 'alliance' then
    select id, status, stripe_subscription_id into _t from public.teams where stripe_subscription_id = _subscription_id;
    if _t.id is null then
      select id, status, stripe_subscription_id into _t from public.teams where owner_id = _user;
      if _t.id is not null and _t.stripe_subscription_id is not null and _t.status = any (_laeuft) and _status <> all (_laeuft) then
        return 'älteres Abo – nichts geändert';
      end if;
    end if;
    if _t.id is null then
      insert into public.teams (owner_id, status, stripe_subscription_id, current_period_end, cancel_at_period_end)
      values (_user, _status, _subscription_id, _period_end, coalesce(_cancel_at_period_end, false))
      returning id, status, stripe_subscription_id into _t;
    else
      update public.teams set status = _status, stripe_subscription_id = _subscription_id, current_period_end = _period_end,
        cancel_at_period_end = coalesce(_cancel_at_period_end, false)
      where id = _t.id;
    end if;
    -- Teamleitung ist selbst Mitglied (wechselt bei Bedarf aus einem anderen, beendeten Team)
    if _status = any (_laeuft) then
      delete from public.team_members where user_id = _user and team_id <> _t.id;
      insert into public.team_members (team_id, user_id) values (_t.id, _user) on conflict do nothing;
    end if;
    return 'alliance ' || _status;
  end if;
  return 'unbekannt';
end;
$$;

-- ---------------------------------------------------------
-- 8) Chat-Dateien: Moderation nur mit Meldung (D6)
-- ---------------------------------------------------------
create or replace function public.chat_attachment_allowed(_name text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  _first text := split_part(coalesce(_name, ''), '/', 1);
  _uuid  constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  _such  text := '/chat_attachments/' || regexp_replace(coalesce(_name, ''), '\.vorschau\.jpg$', ''); -- Vorschau und Original beginnen gleich
begin
  if auth.uid() is null or coalesce(_name, '') = '' or public.is_banned() then return false; end if;
  -- Moderation und Admins: nur Dateien, die in einer Meldung oder in ihrem gemeldeten Zeitraum vorkommen
  if char_length(_name) > 8 and public.is_moderator() and exists (
       select 1 from public.reports r
        where (position('/' in _name) = 0 or _first in (r.chat_id::text, r.window_chat_id::text))
          and (strpos(r.context::text, _such) > 0
               or (r.window_from is not null and exists (
                     select 1 from public.messages m where m.chat_id = r.window_chat_id and m.created_at between r.window_from and r.window_to
                       and strpos(concat_ws(',', m.image_url, m.audio_url), _such) > 0))
               or (r.window_from is not null and exists (
                     select 1 from public.message_history h where h.chat_id = r.window_chat_id and h.original_created_at between r.window_from and r.window_to
                       and strpos(concat_ws(',', h.image_url, h.audio_url), _such) > 0)))) then
    return true;
  end if;
  -- Neuer Speicherort: <Chat-ID>/<Nutzer-ID>/<Datei>
  if position('/' in _name) > 0 then
    if _first !~ _uuid then return false; end if;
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

-- ---------------------------------------------------------
-- 9) Speicher (D8, D9, D12)
-- ---------------------------------------------------------
drop policy if exists "GSRA Profilbilder nur eigener Ordner (hochladen, Sperre)" on storage.objects;
create policy "GSRA Profilbilder nur eigener Ordner (hochladen, Sperre)" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'avatars' or (storage.foldername(name))[1] = (select auth.uid())::text
              or ((storage.foldername(name))[1] = 'foren' and public.can_edit_group_profile((storage.foldername(name))[2])));
drop policy if exists "GSRA Profilbilder nur eigener Ordner (ersetzen, Sperre)" on storage.objects;
create policy "GSRA Profilbilder nur eigener Ordner (ersetzen, Sperre)" on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'avatars' or (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id <> 'avatars' or (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "GSRA Profilbilder nur eigener Ordner (löschen, Sperre)" on storage.objects;
create policy "GSRA Profilbilder nur eigener Ordner (löschen, Sperre)" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'avatars' or (storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_site_admin()));

drop policy if exists "GSRA Speicher: nichts von gesperrten Konten (Sperre)" on storage.objects;
create policy "GSRA Speicher: nichts von gesperrten Konten (Sperre)" on storage.objects as restrictive for insert to authenticated
  with check (not (select public.is_banned()));
drop policy if exists "GSRA Speicher: Mengengrenze (Sperre)" on storage.objects;
create policy "GSRA Speicher: Mengengrenze (Sperre)" on storage.objects as restrictive for insert to authenticated
  with check (public.speicher_menge_ok(bucket_id, name));

-- Die Endungen aus setup_allowed_ext und die Bilder für Spiele ohne Setup-Datei
drop policy if exists "GSRA Setups: nur Setup-Dateien und Bilder (Sperre)" on storage.objects;
create policy "GSRA Setups: nur Setup-Dateien und Bilder (Sperre)" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('setups', 'setups-pro') or name ~* '\.(sto|json|ini|svm|usr|pc|jpe?g|png|webp)$');
drop policy if exists "GSRA Setups: nur Setup-Dateien und Bilder (ersetzen, Sperre)" on storage.objects;
create policy "GSRA Setups: nur Setup-Dateien und Bilder (ersetzen, Sperre)" on storage.objects as restrictive for update to authenticated
  using (true) with check (bucket_id not in ('setups', 'setups-pro') or name ~* '\.(sto|json|ini|svm|usr|pc|jpe?g|png|webp)$');

-- Gäste: Öffentliche Bilder kommen über ihre Adresse, dafür braucht es keine Tabellenrechte
drop policy if exists "GSRA Speicher: Gäste laden nichts hoch (Sperre)" on storage.objects;
create policy "GSRA Speicher: Gäste laden nichts hoch (Sperre)" on storage.objects as restrictive for insert to anon with check (false);
drop policy if exists "GSRA Speicher: Gäste ändern nichts (Sperre)" on storage.objects;
create policy "GSRA Speicher: Gäste ändern nichts (Sperre)" on storage.objects as restrictive for update to anon using (false) with check (false);
drop policy if exists "GSRA Speicher: Gäste löschen nichts (Sperre)" on storage.objects;
create policy "GSRA Speicher: Gäste löschen nichts (Sperre)" on storage.objects as restrictive for delete to anon using (false);

-- ---------------------------------------------------------
-- 10) Rechte (D5, D12)
-- ---------------------------------------------------------
do $$
declare
  t record;
  f record;
begin
  -- Gäste schreiben nirgends direkt; Leeren und Auslöser braucht auch kein Mitglied
  for t in select c.oid::regclass as name from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on table %s from public, anon', t.name);
    execute format('revoke truncate, references, trigger on table %s from public, authenticated', t.name);
  end loop;
  -- Hier schreiben nur geprüfte Funktionen und der Server
  for t in select c.oid::regclass as name from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
            and c.relname in ('billing_customers', 'payments', 'user_plans', 'teams', 'team_members', 'user_bans', 'user_warnings', 'user_blocks', 'user_presence',
                              'chat_members', 'chat_reads', 'setup_votes', 'reports', 'message_history', 'friendships') loop
    execute format('revoke insert, update, delete on table %s from public, authenticated', t.name);
  end loop;

  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
      'gsra_speicher_pfad', 'gsra_name_sauber', 'gsra_name_problem', 'speicher_menge_ok', 'messages_sicherheit', 'chats_sicherheit', 'profiles_sicherheit',
      'marketplace_sicherheit', 'setups_sicherheit', 'setup_contents_sicherheit', 'race_engineer_kosten', 'race_engineer_cost', 'stripe_sync_subscription', 'chat_attachment_allowed', 'username_available') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('gsra_speicher_pfad', 'gsra_name_sauber', 'speicher_menge_ok', 'chat_attachment_allowed', 'username_available') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname = 'username_available' then execute format('grant execute on function %s to anon', f.sig); end if; -- vor der Registrierung
  end loop;
end $$;
-- Auch künftige Tabellen: Gäste bekommen keine Schreibrechte von selbst
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Sicherheit 090' as pruefung,
       case when (select count(*) from pg_trigger t where t.tgname = 'gsra_a_sicherheit' and t.tgenabled <> 'D'
                    and t.tgrelid in ('public.messages'::regclass, 'public.chats'::regclass, 'public.profiles'::regclass, 'public.marketplace'::regclass, 'public.setups'::regclass, 'public.setup_contents'::regclass)) = 6
             and (select count(*) from pg_policy p where not p.polpermissive and p.polrelid = 'storage.objects'::regclass and p.polname like '%Sperre)'
                    and (p.polname like 'GSRA Profilbilder%' or p.polname like 'GSRA Speicher:%' or p.polname like 'GSRA Setups:%')) = 10
             and exists (select 1 from pg_policy p where p.polrelid = 'public.messages'::regclass and p.polname = 'GSRA: Nachrichten nur im eigenen Namen' and not p.polpermissive)
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ohne Schreibrechte, KI-Kosten nur vom Server',
       case when not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
                               and (has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')))
             and not has_function_privilege('authenticated', 'public.race_engineer_cost(text, numeric)', 'execute')
             and not has_function_privilege('authenticated', 'public.race_engineer_kosten(uuid, text, numeric)', 'execute') then 'ja' else 'NEIN' end
union all
-- Nur zur Ansicht: Gibt es schon Setups, deren Download woanders hin zeigt? Dann bitte an Claude schicken
select 'Ältere Setups mit fremder Adresse', count(*)::text from public.setups where file_url ~* '^https?://' and public.gsra_speicher_pfad(file_url, 'setups') is null
union all
select 'Ältere Bilder mit fremder Adresse (Profile, Gruppen)',
       ((select count(*) from public.profiles where avatar_url is not null and public.gsra_speicher_pfad(avatar_url, 'avatars') is null)
        + (select count(*) from public.chats where image_url is not null and public.gsra_speicher_pfad(image_url, 'avatars') is null))::text;
