-- =========================================================
-- GSRA 075: Ehrliche Verkäufer-Bewertungen (Wunsch 24.12.2026)
--
-- Bisher genügte irgendein Chat mit dem Verkäufer, um jedes seiner Inserate zu bewerten – auch ohne dass es je um das
-- Inserat ging, und mehrfach über mehrere Inserate. Ab jetzt (Vorbild: eBay und Kleinanzeigen):
--  1) Kontakt je Inserat: Wer auf „Verkäufer kontaktieren“ klickt, bekommt einen Kontakt zu genau diesem Inserat.
--     Die Datenbank merkt sich, wer wann zuletzt geschrieben hat (nicht was).
--  2) Zwei Arten von Bewertungen:
--     * „kauf“: Der Verkäufer hat bestätigt, dass er an diese Person verkauft hat. Nur diese zählen in der Zufriedenheit
--       und nur hier steht der Kommentar öffentlich. Bewerten geht 60 Tage lang.
--     * „kontakt“: kein Kauf. Bewertet wird nur die Zuverlässigkeit – frühestens 24 Stunden nach der ersten Antwort und
--       bis 30 Tage nach der letzten Nachricht. Hat der Verkäufer 3 Tage lang gar nicht geantwortet, geht genau das zu
--       melden. Ohne Kommentar in der Öffentlichkeit, höchstens eine je Person und Verkäufer.
--  3) Schutz für Verkäufer: Schlechte Bewertungen brauchen einen Grund; „antwortet nicht“ und „meldet sich nicht mehr“
--     prüft die Datenbank nach und nimmt sie von selbst zurück, sobald sich der Verkäufer meldet. Er kann einmal öffentlich
--     antworten und Bewertungen melden (das Moderationsteam prüft). Wer bewertet hat, sehen nur er und das Team.
--  4) Zuverlässigkeit wird zusätzlich gemessen: Anteil beantworteter Anfragen und übliche Antwortzeit (180 Tage).
--  5) Bewertungen aus der Zeit davor zählen als „kontakt“. Für die Coach-Lizenz zählen nur bestätigte Käufe, je Käufer eine.
--
-- Schreiben nur über geprüfte Funktionen. Braucht 023, 024, 026, 027. Darf mehrfach laufen. Am Ende: Kontrollabfrage.
-- =========================================================

-- ---------------------------------------------------------
-- 1) Kontakte je Inserat
-- ---------------------------------------------------------
create table if not exists public.marktplatz_kontakte (
  id              uuid primary key default gen_random_uuid(),
  listing_id      text not null,
  listing_title   text not null default '',
  seller_id       uuid not null references auth.users (id) on delete cascade,
  buyer_id        uuid not null references auth.users (id) on delete cascade,
  chat_id         uuid references public.chats (id) on delete set null,
  started_at      timestamptz not null default now(),
  buyer_first_at  timestamptz,
  buyer_last_at   timestamptz,
  seller_first_at timestamptz,
  seller_last_at  timestamptz,
  gekauft_at      timestamptz,   -- Käufer sagt: gekauft
  verkauft_at     timestamptz,   -- Verkäufer bestätigt
  abgelehnt_at    timestamptz,   -- Verkäufer sagt: nicht an diese Person
  constraint marktplatz_kontakte_einmal unique (listing_id, buyer_id),
  constraint marktplatz_kontakte_zwei check (buyer_id <> seller_id)
);
create index if not exists marktplatz_kontakte_chat on public.marktplatz_kontakte (chat_id, started_at desc);
create index if not exists marktplatz_kontakte_seller on public.marktplatz_kontakte (seller_id, started_at desc);
create index if not exists marktplatz_kontakte_buyer on public.marktplatz_kontakte (buyer_id, started_at desc);

alter table public.marktplatz_kontakte enable row level security;
revoke all on public.marktplatz_kontakte from public, anon, authenticated;
drop policy if exists "Gesperrte Konten haben keinen Zugriff" on public.marktplatz_kontakte;
create policy "Gesperrte Konten haben keinen Zugriff" on public.marktplatz_kontakte
  as restrictive for all to authenticated
  using (not (select public.is_banned())) with check (not (select public.is_banned()));
drop policy if exists "GSRA Zwei-Faktor erforderlich" on public.marktplatz_kontakte;
create policy "GSRA Zwei-Faktor erforderlich" on public.marktplatz_kontakte
  as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- ---------------------------------------------------------
-- 2) Bewertungen: Art, Gründe, Antwort des Verkäufers
-- ---------------------------------------------------------
alter table public.seller_ratings add column if not exists art text not null default 'kontakt';
alter table public.seller_ratings add column if not exists reply text;
alter table public.seller_ratings add column if not exists reply_at timestamptz;
alter table public.seller_ratings drop constraint if exists seller_ratings_art_check;
alter table public.seller_ratings add constraint seller_ratings_art_check check (art in ('kauf', 'kontakt'));
alter table public.seller_ratings drop constraint if exists seller_ratings_reply_check;
alter table public.seller_ratings add constraint seller_ratings_reply_check check (reply is null or char_length(reply) between 2 and 300);
alter table public.seller_ratings drop constraint if exists seller_ratings_tags_check;
alter table public.seller_ratings add constraint seller_ratings_tags_check check (tags <@ array[
  'freundlich', 'zuverlaessig', 'schnelle_antwort', 'wie_beschrieben',
  'keine_antwort', 'meldet_sich_nicht', 'unfreundlich', 'absprache_gebrochen', 'preis_geaendert', 'nicht_wie_beschrieben', 'nicht_geliefert']::text[]);

-- Lesen: nur eigene (abgegebene und erhaltene) und das Moderationsteam. Öffentlich sind seller_reviews und profile_reputation –
-- ohne den Namen der Person, die bewertet hat.
drop policy if exists "GSRA Bewertungen lesen" on public.seller_ratings;
create policy "GSRA Bewertungen lesen" on public.seller_ratings for select to authenticated
  using (rater_id = (select auth.uid()) or seller_id = (select auth.uid()) or (select public.is_moderator()));

-- Löscht die Datenbank eine überholte Bewertung selbst („meldet sich nicht“, und dann doch), ist das kein Eingriff der Moderation.
-- Und: Wird ein ganzes Konto gelöscht, verschwinden seine Bewertungen mit. Das Protokoll wollte dann auf ein Konto zeigen, das es
-- nicht mehr gibt – das Löschen brach ab (Fund 24.12., betraf das Löschen von Konten im Supabase-Dashboard).
create or replace function public.review_log_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'seller_ratings' then
    if auth.uid() is distinct from old.rater_id and coalesce(current_setting('gsra.markt_auto', true), '') <> 'an'
       and exists (select 1 from auth.users u where u.id = old.rater_id) then
      insert into public.moderation_log (actor_id, action, target_user, details)
      values (auth.uid(), 'bewertung_geloescht', old.rater_id,
              jsonb_build_object('inserat', old.listing_title, 'kommentar', left(coalesce(old.comment, ''), 300)));
    end if;
  elsif auth.uid() is distinct from old.user_id and exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.moderation_log (actor_id, action, target_user, details)
    values (auth.uid(), 'kommentar_geloescht', old.user_id,
            jsonb_build_object('setup', old.setup_id, 'kommentar', left(coalesce(old.comment, ''), 300)));
  end if;
  return null;
end;
$$;
revoke execute on function public.review_log_delete() from public, anon, authenticated;

create or replace function public.coaching_review_log_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is distinct from old.buyer_id and exists (select 1 from auth.users u where u.id = old.buyer_id) then
    insert into public.moderation_log (actor_id, action, target_user, details)
    values (auth.uid(), 'coaching_bewertung_geloescht', old.buyer_id, jsonb_build_object('coach', old.coach_id));
  end if;
  return null;
end;
$$;
revoke execute on function public.coaching_review_log_delete() from public, anon, authenticated;

-- ---------------------------------------------------------
-- 3) Wer hat zuletzt geschrieben? (nur Zeitpunkte, kein Inhalt)
-- ---------------------------------------------------------
create or replace function public.markt_kontakt_merken()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _k record;
begin
  -- die automatische erste Zeile „Anfrage zu: …“ ist noch keine eigene Nachricht
  if new.sender_id is null or coalesce(new.text, '') like 'Anfrage zu: %' then return null; end if;
  for _k in
    update public.marktplatz_kontakte k set
      buyer_first_at  = case when new.sender_id = k.buyer_id then coalesce(k.buyer_first_at, now()) else k.buyer_first_at end,
      buyer_last_at   = case when new.sender_id = k.buyer_id then now() else k.buyer_last_at end,
      seller_first_at = case when new.sender_id = k.seller_id then coalesce(k.seller_first_at, now()) else k.seller_first_at end,
      seller_last_at  = case when new.sender_id = k.seller_id then now() else k.seller_last_at end
    where k.chat_id = new.chat_id and k.started_at > now() - interval '180 days' and new.sender_id in (k.buyer_id, k.seller_id)
    returning k.seller_id, k.buyer_id, k.listing_id
  loop
    -- Der Verkäufer meldet sich (wieder): Bewertungen, die genau das Gegenteil sagen, sind überholt
    if new.sender_id = _k.seller_id and exists (select 1 from public.seller_ratings r where r.rater_id = _k.buyer_id
        and r.listing_id = _k.listing_id and r.tags && array['keine_antwort', 'meldet_sich_nicht']) then
      perform set_config('gsra.markt_auto', 'an', true);
      delete from public.seller_ratings r where r.rater_id = _k.buyer_id and r.listing_id = _k.listing_id
        and r.tags && array['keine_antwort', 'meldet_sich_nicht'];
      perform set_config('gsra.markt_auto', '', true);
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.markt_kontakt_merken() from public, anon, authenticated;
drop trigger if exists gsra_markt_kontakt on public.messages;
create trigger gsra_markt_kontakt after insert on public.messages for each row execute function public.markt_kontakt_merken();

-- Laufende Anfragen von vorher („Anfrage zu: …“) übernehmen, damit auch sie bewertet werden können
insert into public.marktplatz_kontakte (listing_id, listing_title, seller_id, buyer_id, chat_id, started_at, buyer_first_at, buyer_last_at, seller_first_at, seller_last_at)
select distinct on (a.listing_id, a.buyer_id) a.listing_id, a.title, a.seller_id, a.buyer_id, a.chat_id, a.started_at,
       min(b.created_at) filter (where b.sender_id = a.buyer_id) over w, max(b.created_at) filter (where b.sender_id = a.buyer_id) over w,
       min(b.created_at) filter (where b.sender_id = a.seller_id) over w, max(b.created_at) filter (where b.sender_id = a.seller_id) over w
from (select m.id::text as listing_id, left(coalesce(m.title, ''), 160) as title, m.user_id::text::uuid as seller_id, x.sender_id as buyer_id,
             x.chat_id, min(x.created_at) as started_at
      from public.messages x
      join public.chats c on c.id = x.chat_id and c.title is null and c.user1_id <> c.user2_id and x.sender_id in (c.user1_id, c.user2_id)
      join public.marketplace m on m.user_id::text = (case when c.user1_id = x.sender_id then c.user2_id else c.user1_id end)::text
                               and x.text = left('Anfrage zu: ' || m.title, 500)
      where x.text like 'Anfrage zu: %' and x.created_at > now() - interval '120 days'
      group by 1, 2, 3, 4, 5) a
left join public.messages b on b.chat_id = a.chat_id and b.created_at >= a.started_at and coalesce(b.text, '') not like 'Anfrage zu: %'
window w as (partition by a.listing_id, a.buyer_id)
order by a.listing_id, a.buyer_id
on conflict do nothing;

-- ---------------------------------------------------------
-- 4) „Verkäufer kontaktieren“: Chat öffnen und Kontakt zu genau diesem Inserat festhalten
-- ---------------------------------------------------------
create or replace function public.markt_kontakt(_listing_id text)
returns uuid
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _item record;
  _alt  public.marktplatz_kontakte;
  _chat uuid;
  _text text;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select m.id::text as id, m.user_id::text::uuid as seller, coalesce(m.title, '') as title, m.status into _item
    from public.marketplace m where m.id::text = _listing_id;
  if _item.id is null then raise exception 'Dieses Inserat gibt es nicht mehr.'; end if;
  if _item.seller = _me then raise exception 'Das ist dein eigenes Inserat.'; end if;

  select * into _alt from public.marktplatz_kontakte k where k.listing_id = _item.id and k.buyer_id = _me;
  if _alt.id is null then
    if _item.status = 'verkauft' then raise exception 'Dieser Artikel ist schon verkauft.'; end if;
    if exists (select 1 from public.user_blocks b
               where (b.blocker_id = _item.seller and b.blocked_id = _me) or (b.blocker_id = _me and b.blocked_id = _item.seller)) then
      raise exception 'Ein Chat mit dieser Person ist nicht möglich.';
    end if;
    perform pg_advisory_xact_lock(hashtext('gsra_markt_kontakt:' || _me::text));
    if (select count(*) from public.marktplatz_kontakte k where k.buyer_id = _me and k.started_at > now() - interval '1 day') >= 40 then
      raise exception 'Zu viele Anfragen heute. Bitte versuche es morgen erneut.';
    end if;
    delete from public.marktplatz_kontakte k where k.buyer_id = _me and k.started_at < now() - interval '400 days';
  end if;

  _text := left('Anfrage zu: ' || _item.title, 500);
  _chat := public.start_direct_chat(_item.seller, _text);
  if _alt.id is null then
    insert into public.marktplatz_kontakte (listing_id, listing_title, seller_id, buyer_id, chat_id)
      values (_item.id, left(_item.title, 160), _item.seller, _me, _chat) on conflict do nothing;
    -- bestehender Chat: Der Verkäufer soll sehen, um welches Inserat es geht
    if not exists (select 1 from public.messages x where x.chat_id = _chat and x.sender_id = _me and x.text = _text
                   and x.created_at > now() - interval '10 minutes') then
      insert into public.messages (chat_id, sender_id, text) values (_chat, _me, _text);
      update public.chats set last_message = _text where id = _chat;
    end if;
  elsif _alt.chat_id is distinct from _chat then
    update public.marktplatz_kontakte set chat_id = _chat where id = _alt.id;
  end if;
  return _chat;
end;
$$;

-- ---------------------------------------------------------
-- 5) Darf bewertet werden? (nur intern) – „stand“: kauf, kontakt, keine_antwort, warten, abgelaufen, kein_kontakt
-- ---------------------------------------------------------
create or replace function public.markt_bewertung_stand(_k public.marktplatz_kontakte)
returns jsonb
language sql
stable
set search_path = public
as $$
  select case
    when _k.id is null then jsonb_build_object('stand', 'kein_kontakt')
    when _k.verkauft_at is not null then
      case when _k.verkauft_at > now() - interval '60 days'
        then jsonb_build_object('stand', 'kauf', 'bis', _k.verkauft_at + interval '60 days')
        else jsonb_build_object('stand', 'abgelaufen') end
    when _k.buyer_first_at is null then jsonb_build_object('stand', 'kein_kontakt')
    when greatest(_k.buyer_last_at, _k.seller_last_at) < now() - interval '30 days' then jsonb_build_object('stand', 'abgelaufen')
    when _k.seller_first_at is null then
      case when _k.buyer_first_at <= now() - interval '3 days'
        then jsonb_build_object('stand', 'keine_antwort', 'bis', _k.buyer_last_at + interval '30 days')
        else jsonb_build_object('stand', 'warten', 'ab', _k.buyer_first_at + interval '3 days', 'grund', 'antwort') end
    when _k.seller_first_at > now() - interval '24 hours'
      then jsonb_build_object('stand', 'warten', 'ab', _k.seller_first_at + interval '24 hours', 'grund', 'gespraech')
    else jsonb_build_object('stand', 'kontakt', 'bis', greatest(_k.buyer_last_at, _k.seller_last_at) + interval '30 days',
      'still', _k.buyer_last_at > _k.seller_last_at and _k.buyer_last_at <= now() - interval '3 days')
  end;
$$;

-- Für die Seite: Stand zu einem Inserat, dazu die eigene Bewertung
create or replace function public.markt_stand(_listing_id text)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _k  public.marktplatz_kontakte;
  _r  record;
begin
  if _me is null or not public.mfa_ok() or public.is_banned() then return jsonb_build_object('stand', 'kein_kontakt'); end if;
  select * into _k from public.marktplatz_kontakte k where k.listing_id = _listing_id and k.buyer_id = _me;
  select r.rating, r.tags, r.comment, r.art into _r from public.seller_ratings r where r.listing_id = _listing_id and r.rater_id = _me;
  return public.markt_bewertung_stand(_k) || jsonb_build_object(
    'gekauft', _k.gekauft_at is not null, 'bestaetigt', _k.verkauft_at is not null, 'abgelehnt', _k.abgelehnt_at is not null,
    'bewertung', case when _r.rating is null then null else to_jsonb(_r) end);
end;
$$;

-- ---------------------------------------------------------
-- 6) Bewerten (gleicher Name wie bisher, neue Regeln)
-- ---------------------------------------------------------
create or replace function public.rate_seller(_listing_id text, _rating integer, _tags text[] default '{}', _comment text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me       uuid := auth.uid();
  _k        public.marktplatz_kontakte;
  _s        jsonb;
  _stand    text;
  _gut      text[] := array['freundlich', 'zuverlaessig', 'schnelle_antwort'];
  _schlecht text[] := array['unfreundlich', 'absprache_gebrochen', 'preis_geaendert'];
  _t        text[];
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _rating is null or _rating not in (-2, -1, 0, 1) then raise exception 'Bitte wähle „Ideal“, „In Ordnung“, „Mangelhaft“ oder „Schlecht“.'; end if;
  if exists (select 1 from public.marketplace m where m.id::text = _listing_id and m.user_id::text = _me::text) then
    raise exception 'Dein eigenes Inserat kannst du nicht bewerten.';
  end if;
  select * into _k from public.marktplatz_kontakte k where k.listing_id = _listing_id and k.buyer_id = _me for update;
  _s := public.markt_bewertung_stand(_k);
  _stand := _s ->> 'stand';
  if _stand = 'kein_kontakt' then
    raise exception 'Bewerten kannst du, sobald du dem Verkäufer zu diesem Inserat geschrieben hast.';
  elsif _stand = 'warten' then
    raise exception 'Bewerten kannst du in etwa % Stunden – so hat der Verkäufer Zeit für eine Antwort.',
      greatest(1, ceil(extract(epoch from ((_s ->> 'ab')::timestamptz - now())) / 3600))::integer;
  elsif _stand = 'abgelaufen' then
    raise exception 'Die Zeit zum Bewerten ist abgelaufen.';
  end if;

  if _stand = 'keine_antwort' then
    if _rating >= 0 then raise exception 'Der Verkäufer hat noch nicht geantwortet – melden kannst du nur, dass er nicht antwortet.'; end if;
    _t := array['keine_antwort'];
  else
    if _stand = 'kauf' then
      _gut := _gut || 'wie_beschrieben'::text;
      _schlecht := _schlecht || array['nicht_wie_beschrieben', 'nicht_geliefert'];
    elsif (_s ->> 'still')::boolean then
      _schlecht := _schlecht || 'meldet_sich_nicht'::text;
    end if;
    select coalesce(array_agg(distinct x), '{}') into _t from unnest(coalesce(_tags, '{}')) x
      where x = any(_gut) or (_rating < 0 and x = any(_schlecht));
    if _rating < 0 and not (_t && _schlecht) then
      raise exception 'Bitte wähle einen Grund aus. So bleibt es auch für den Verkäufer fair.';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('gsra_bewertung:' || _me::text));
  if not exists (select 1 from public.seller_ratings r where r.rater_id = _me and r.listing_id = _listing_id)
     and (select count(*) from public.seller_ratings r where r.rater_id = _me and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Zu viele Bewertungen heute. Bitte versuche es morgen erneut.';
  end if;
  -- ohne Kauf höchstens eine Stimme je Verkäufer: die neueste zählt
  if _stand <> 'kauf' then
    delete from public.seller_ratings r where r.rater_id = _me and r.seller_id = _k.seller_id and r.art = 'kontakt' and r.listing_id <> _listing_id;
  end if;

  insert into public.seller_ratings (listing_id, listing_title, seller_id, rater_id, rating, tags, comment, art)
  values (_k.listing_id, _k.listing_title, _k.seller_id, _me, _rating, _t,
          case when _stand = 'kauf' or _k.gekauft_at is not null then nullif(left(trim(coalesce(_comment, '')), 500), '') end,
          case when _stand = 'kauf' then 'kauf' else 'kontakt' end)
  on conflict (rater_id, listing_id) do update
    set rating = excluded.rating, tags = excluded.tags, comment = excluded.comment, art = excluded.art, updated_at = now();
end;
$$;

-- ---------------------------------------------------------
-- 7) Kauf: Käufer sagt „gekauft“, Verkäufer bestätigt
-- ---------------------------------------------------------
create or replace function public.markt_gekauft(_listing_id text)
returns void
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _k  public.marktplatz_kontakte;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _k from public.marktplatz_kontakte k where k.listing_id = _listing_id and k.buyer_id = _me for update;
  if _k.id is null or _k.buyer_first_at is null or _k.seller_first_at is null then
    raise exception 'Dafür müsst ihr euch zuerst zu diesem Inserat geschrieben haben.';
  end if;
  update public.marktplatz_kontakte set gekauft_at = coalesce(gekauft_at, now()) where id = _k.id;
end;
$$;

create or replace function public.markt_verkauft(_listing_id text, _buyer uuid default null)
returns void
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me   uuid := auth.uid();
  _item record;
  _k    public.marktplatz_kontakte;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select m.id::text as id, m.status into _item from public.marketplace m where m.id::text = _listing_id and m.user_id::text = _me::text;
  if _item.id is not null and _item.status <> 'verkauft' then
    update public.marketplace set status = 'verkauft' where id::text = _item.id;
  elsif _item.id is null and _buyer is null then
    raise exception 'Dieses Inserat gibt es nicht mehr.';
  end if;
  if _buyer is null then return; end if;
  select * into _k from public.marktplatz_kontakte k where k.listing_id = _listing_id and k.buyer_id = _buyer and k.seller_id = _me for update;
  if _k.id is null then raise exception 'Diese Person hat dir zu dem Inserat nicht geschrieben.'; end if;
  if _k.verkauft_at is not null then return; end if;
  update public.marktplatz_kontakte set verkauft_at = now(), abgelehnt_at = null where id = _k.id;
  update public.seller_ratings set art = 'kauf' where rater_id = _buyer and listing_id = _listing_id and seller_id = _me and _k.gekauft_at is not null;
  -- der Käufer erfährt es im Chat (wie jede andere Nachricht) – nicht, wenn jemand von beiden blockiert hat
  if _k.chat_id is not null and not exists (select 1 from public.user_blocks b
      where (b.blocker_id = _me and b.blocked_id = _buyer) or (b.blocker_id = _buyer and b.blocked_id = _me)) then
    insert into public.messages (chat_id, sender_id, text)
      values (_k.chat_id, _me, left('Verkauft: ' || _k.listing_title || '. Danke! Du kannst den Kauf jetzt oben im Chat bewerten.', 500));
    update public.chats set last_message = left('Verkauft: ' || _k.listing_title, 500) where id = _k.chat_id;
  end if;
end;
$$;

create or replace function public.markt_nicht_verkauft(_listing_id text, _buyer uuid)
returns void
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  -- ein bestätigter Kauf lässt sich nicht zurücknehmen (sonst ließe sich eine schlechte Bewertung wegdrücken)
  update public.marktplatz_kontakte set abgelehnt_at = now()
    where listing_id = _listing_id and buyer_id = _buyer and seller_id = _me and verkauft_at is null and gekauft_at is not null;
  if not found then raise exception 'Hier ist nichts zu bestätigen.'; end if;
end;
$$;

-- An wen verkauft? Alle, die zu diesem Inserat geschrieben haben (nur für den Eigentümer)
create or replace function public.markt_interessenten(_listing_id text)
returns table (user_id uuid, username text, zuletzt timestamptz, gekauft boolean, bestaetigt boolean)
language sql
stable security definer
set search_path = public
as $$
  select k.buyer_id, coalesce(p.username, 'GSRA-Mitglied'), greatest(k.buyer_last_at, k.seller_last_at, k.started_at),
         k.gekauft_at is not null and k.abgelehnt_at is null, k.verkauft_at is not null
  from public.marktplatz_kontakte k left join public.profiles p on p.id = k.buyer_id
  where k.listing_id = _listing_id and k.seller_id = auth.uid() and not public.is_banned() and public.mfa_ok()
  order by (k.gekauft_at is not null) desc, 3 desc
  limit 30;
$$;

-- Leiste im Chat: die neuesten Inserate, um die es in diesem Direktchat geht (für beide Seiten)
create or replace function public.markt_chat(_chat_id uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.eintrag order by x.zeit desc), '[]'::jsonb) from (
    select greatest(k.started_at, k.buyer_last_at, k.seller_last_at) as zeit,
      jsonb_build_object('listing_id', k.listing_id, 'title', coalesce(m.title, k.listing_title), 'price', m.price, 'status', coalesce(m.status, 'weg'),
        'image', m.images[1], 'rolle', case when k.seller_id = auth.uid() then 'verkaeufer' else 'kaeufer' end,
        'person', case when k.seller_id = auth.uid() then k.buyer_id else k.seller_id end,
        'gekauft', k.gekauft_at is not null, 'bestaetigt', k.verkauft_at is not null, 'abgelehnt', k.abgelehnt_at is not null,
        'bewertet', exists (select 1 from public.seller_ratings r where r.listing_id = k.listing_id and r.rater_id = k.buyer_id and k.buyer_id = auth.uid()))
      || case when k.buyer_id = auth.uid() then public.markt_bewertung_stand(k) else '{}'::jsonb end as eintrag
    from public.marktplatz_kontakte k left join public.marketplace m on m.id::text = k.listing_id
    where k.chat_id = _chat_id and auth.uid() in (k.buyer_id, k.seller_id) and k.started_at > now() - interval '120 days'
      and not public.is_banned() and public.mfa_ok()
    order by 1 desc limit 3
  ) x;
$$;

-- ---------------------------------------------------------
-- 8) Bewertungen lesen, antworten, melden
-- ---------------------------------------------------------
-- Öffentlich: nur bestätigte Käufe, ohne Namen, nur Monat. Der Verkäufer selbst sieht zusätzlich die Kontakt-Bewertungen
-- und wer bewertet hat (er kennt die Person ohnehin aus dem Chat).
create or replace function public.seller_reviews(_user uuid, _limit integer default 10)
returns table (id uuid, art text, rating smallint, tags text[], comment text, monat date, reply text, reply_offen boolean, von text, inserat text)
language sql
stable security definer
set search_path = public
as $$
  select case when _user = auth.uid() then r.id end, r.art, r.rating, r.tags, case when r.art = 'kauf' then r.comment end,
         date_trunc('month', r.created_at)::date, r.reply,
         _user = auth.uid() and r.art = 'kauf' and (r.reply is null or r.reply_at < r.updated_at),
         case when _user = auth.uid() then coalesce(p.username, 'GSRA-Mitglied') end,
         case when _user = auth.uid() then r.listing_title end
  from public.seller_ratings r left join public.profiles p on p.id = r.rater_id
  where auth.uid() is not null and not public.is_banned() and public.mfa_ok()
    and r.seller_id = _user and (r.art = 'kauf' or _user = auth.uid())
  order by r.updated_at desc
  limit least(greatest(coalesce(_limit, 10), 1), 50);
$$;

create or replace function public.markt_antwort(_rating_id uuid, _text text)
returns void
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _t  text := nullif(left(trim(regexp_replace(coalesce(_text, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 300), '');
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _t is null or char_length(_t) < 2 then raise exception 'Bitte schreib eine kurze Antwort.'; end if;
  update public.seller_ratings set reply = _t, reply_at = now()
    where id = _rating_id and seller_id = _me and art = 'kauf' and (reply is null or reply_at < updated_at);
  if not found then raise exception 'Auf diese Bewertung kannst du nicht (noch einmal) antworten.'; end if;
end;
$$;

create or replace function public.markt_bewertung_melden(_rating_id uuid, _reason text, _details text default null)
returns uuid
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me     uuid := auth.uid();
  _r      public.seller_ratings;
  _report uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'Bitte wähle einen Grund.'; end if;
  select * into _r from public.seller_ratings r where r.id = _rating_id and r.seller_id = _me;
  if _r.id is null then raise exception 'Diese Bewertung gibt es nicht mehr.'; end if;
  if exists (select 1 from public.reports p where p.scope = 'bewertung' and p.context ->> 'rating_id' = _r.id::text and p.reporter_id = _me) then
    raise exception 'Du hast diese Bewertung bereits gemeldet. Das GSRA-Team prüft sie.';
  end if;
  if (select count(*) from public.reports where reporter_id = _me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Du hast in kurzer Zeit sehr viele Meldungen gesendet. Bitte versuche es später erneut.';
  end if;
  insert into public.reports (reporter_id, reported_id, scope, whole_chat, reason, details, context)
  values (_me, _r.rater_id, 'bewertung', false, left(trim(_reason), 80), nullif(left(trim(coalesce(_details, '')), 1000), ''),
          jsonb_build_object('rating_id', _r.id, 'listing_id', _r.listing_id, 'title', _r.listing_title, 'art', _r.art, 'rating', _r.rating,
                             'tags', to_jsonb(_r.tags), 'comment', _r.comment, 'created_at', _r.created_at))
  returning id into _report;
  return _report;
end;
$$;

-- Moderation: gemeldete Bewertung entfernen und die Meldung damit abschließen (steht im Protokoll)
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check check (status in ('offen', 'verwarnt', 'gesperrt', 'verworfen', 'entfernt'));
create or replace function public.markt_bewertung_entfernen(_report_id uuid)
returns void
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _p public.reports;
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  select * into _p from public.reports p where p.id = _report_id and p.scope = 'bewertung' and p.status = 'offen' for update;
  if _p.id is null then raise exception 'Diese Meldung ist bereits erledigt.'; end if;
  delete from public.seller_ratings r where r.id::text = _p.context ->> 'rating_id';
  update public.reports set status = 'entfernt', resolved_by = auth.uid(), resolved_at = now() where id = _p.id;
end;
$$;

-- ---------------------------------------------------------
-- 9) Zufriedenheit und Zuverlässigkeit im Profil
-- ---------------------------------------------------------
create or replace function public.markt_zuverlaessigkeit(_user uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'anfragen', count(*),
    'beantwortet', count(*) filter (where k.seller_first_at is not null),
    'minuten', round((percentile_cont(0.5) within group (order by extract(epoch from (k.seller_first_at
                        - case when k.buyer_first_at <= k.seller_first_at then k.buyer_first_at else k.started_at end)) / 60)
                      filter (where k.seller_first_at is not null))::numeric),
    'gut', (select count(*) from public.seller_ratings r where r.seller_id = _user and r.art = 'kontakt' and r.rating >= 0),
    'schlecht', (select count(*) from public.seller_ratings r where r.seller_id = _user and r.art = 'kontakt' and r.rating < 0))
  from public.marktplatz_kontakte k
  where k.seller_id = _user and k.buyer_first_at is not null and k.started_at > now() - interval '180 days'
    and (k.seller_first_at is not null or k.buyer_first_at < now() - interval '3 days');
$$;

create or replace function public.profile_reputation(_user uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    -- nur bestätigte Käufe, je Käufer zählt die neueste Bewertung
    'marktplatz', (select jsonb_build_object(
        'anzahl', count(*),
        'ideal', count(*) filter (where rating = 1),
        'in_ordnung', count(*) filter (where rating = 0),
        'mangelhaft', count(*) filter (where rating = -1),
        'schlecht', count(*) filter (where rating = -2),
        'freundlich', count(*) filter (where 'freundlich' = any(tags)),
        'zuverlaessig', count(*) filter (where 'zuverlaessig' = any(tags)),
        'schnelle_antwort', count(*) filter (where 'schnelle_antwort' = any(tags)),
        'wie_beschrieben', count(*) filter (where 'wie_beschrieben' = any(tags)))
      from (select distinct on (r.rater_id) r.rating, r.tags from public.seller_ratings r
            where r.seller_id = _user and r.art = 'kauf' order by r.rater_id, r.updated_at desc) m),
    'zuverlaessigkeit', public.markt_zuverlaessigkeit(_user),
    'setups', (select jsonb_build_object(
        'anzahl', count(*),
        'ideal', count(*) filter (where r.verdict = 'ideal'),
        'in_ordnung', count(*) filter (where r.verdict = 'in_ordnung'),
        'mangelhaft', count(*) filter (where r.verdict = 'mangelhaft'),
        'schlecht', count(*) filter (where r.verdict = 'schlecht'))
      from public.setup_reviews r join public.setups s on s.id::text = r.setup_id
      where s.uploader_id::text = _user::text),
    'setup_stimmen', (select jsonb_build_object(
        'setups', count(*), 'likes', coalesce(sum(likes), 0), 'dislikes', coalesce(sum(dislikes), 0))
      from public.setups where uploader_id::text = _user::text),
    'coaching', (select jsonb_build_object(
        'angebote', (select count(*) from public.coaching_offers o where o.coach_id = _user and o.active),
        'erledigt', (select count(*) from public.coaching_bookings b where b.coach_id = _user and b.status = 'erledigt'),
        'lizenz', public.coach_license_active(_user),
        'pro', public.is_pro_creator(_user),
        'anzahl', count(*),
        'ideal', count(*) filter (where rating = 1),
        'in_ordnung', count(*) filter (where rating = 0),
        'mangelhaft', count(*) filter (where rating = -1),
        'schlecht', count(*) filter (where rating = -2),
        'kompetent', count(*) filter (where 'kompetent' = any(tags)),
        'erklaert_gut', count(*) filter (where 'erklaert_gut' = any(tags)),
        'puenktlich', count(*) filter (where 'puenktlich' = any(tags)),
        'hat_geholfen', count(*) filter (where 'hat_geholfen' = any(tags)))
      from public.coaching_reviews where coach_id = _user)
  );
$$;

-- Coach-Lizenz (026): im Marktplatz zählen nur noch bestätigte Käufe, je Käufer eine Bewertung
create or replace function public.coach_license_progress(_user uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _r      jsonb := public.coach_license_rules();
  _days   integer;
  _points integer;
  _n      integer;
  _avg    numeric;
  _clean  boolean;
  _ok     jsonb;
begin
  select coalesce(floor(extract(epoch from (now() - created_at)) / 86400)::integer, 0) into _days from auth.users where id = _user;
  select coalesce(sum(coalesce(likes, 0)) - sum(coalesce(dislikes, 0)), 0)::integer into _points
    from public.setups where uploader_id::text = _user::text;
  -- Skala 0–3: Ideal 3, In Ordnung 2, Mangelhaft 1, Schlecht 0 (Marktplatz: rating -2..1 → +2)
  select count(*), avg(score) into _n, _avg from (
    select (m.rating + 2)::numeric as score from (select distinct on (r.rater_id) r.rating from public.seller_ratings r
      where r.seller_id = _user and r.art = 'kauf' order by r.rater_id, r.updated_at desc) m
    union all
    select case r.verdict when 'ideal' then 3 when 'in_ordnung' then 2 when 'mangelhaft' then 1 else 0 end::numeric
      from public.setup_reviews r join public.setups s on s.id::text = r.setup_id
     where s.uploader_id::text = _user::text
  ) x;
  _clean := not exists (select 1 from public.user_warnings w
                        where w.user_id = _user and w.created_at > now() - make_interval(days => (_r ->> 'ruhe_tage')::integer))
        and not exists (select 1 from public.user_bans b
                        where b.user_id = _user
                          and (b.created_at > now() - make_interval(days => (_r ->> 'ruhe_tage')::integer)
                               or (b.lifted_at is null and (b.banned_until is null or b.banned_until > now()))));
  _ok := jsonb_build_object(
    'dauer', coalesce(_days, 0) >= (_r ->> 'mitglied_tage')::integer,
    'setups', _points >= (_r ->> 'setup_punkte')::integer,
    'bewertungen', _n >= (_r ->> 'bewertungen')::integer and coalesce(_avg, 0) >= (_r ->> 'schnitt')::numeric,
    'verhalten', _clean);
  return jsonb_build_object(
    'mitglied_tage', coalesce(_days, 0), 'setup_punkte', _points, 'bewertungen', _n, 'schnitt', round(coalesce(_avg, 0), 2),
    'erfuellt', _ok,
    'alle', (_ok ->> 'dauer')::boolean and (_ok ->> 'setups')::boolean and (_ok ->> 'bewertungen')::boolean and (_ok ->> 'verhalten')::boolean);
end;
$$;

-- ---------------------------------------------------------
-- 10) Rechte
-- ---------------------------------------------------------
do $$
declare f text;
begin
  -- nur intern
  foreach f in array array['public.markt_bewertung_stand(public.marktplatz_kontakte)', 'public.markt_zuverlaessigkeit(uuid)',
      'public.coach_license_progress(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  -- für Angemeldete
  foreach f in array array['public.markt_kontakt(text)', 'public.markt_stand(text)', 'public.rate_seller(text, integer, text[], text)',
      'public.markt_gekauft(text)', 'public.markt_verkauft(text, uuid)', 'public.markt_nicht_verkauft(text, uuid)', 'public.markt_interessenten(text)',
      'public.markt_chat(uuid)', 'public.seller_reviews(uuid, integer)', 'public.markt_antwort(uuid, text)',
      'public.markt_bewertung_melden(uuid, text, text)', 'public.markt_bewertung_entfernen(uuid)', 'public.profile_reputation(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle (ändert nichts)
-- ---------------------------------------------------------
select 'Kontakte, Bewertungen und Regeln' as pruefung,
       case when to_regprocedure('public.markt_kontakt(text)') is not null and to_regprocedure('public.markt_chat(uuid)') is not null
             and exists (select 1 from pg_trigger where tgname = 'gsra_markt_kontakt')
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'seller_ratings' and column_name = 'art')
             and (select prosrc from pg_proc where oid = 'public.rate_seller(text, integer, text[], text)'::regprocedure) like '%markt_bewertung_stand%'
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Nur über geprüfte Funktionen, Gäste gesperrt',
       case when not has_table_privilege('authenticated', 'public.marktplatz_kontakte', 'SELECT')
             and not has_table_privilege('authenticated', 'public.seller_ratings', 'INSERT')
             and not has_function_privilege('anon', 'public.rate_seller(text, integer, text[], text)', 'EXECUTE')
             and not has_function_privilege('anon', 'public.seller_reviews(uuid, integer)', 'EXECUTE')
             and not has_function_privilege('authenticated', 'public.markt_bewertung_stand(public.marktplatz_kontakte)', 'EXECUTE')
            then 'ja' else 'NEIN' end;
