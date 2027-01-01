-- =========================================================
-- GSRA – 092: Meldesystem – begründete Entscheidungen, Einspruch, eigene Meldungen, feste Löschfristen (Wunsch 01.01.2027)
-- =========================================================
-- Vorbild sind die Pflichten für Hoster aus dem europäischen Gesetz über digitale Dienste (Eingang bestätigen, Entscheidung
-- mitteilen und begründen, Weg zum Widerspruch zeigen) und die Datensparsamkeit der DSGVO (nichts länger behalten als nötig).
--  * Wer meldet, sieht unter „Meine Meldungen“ den Stand und das Ergebnis, aber keine Einzelheiten über die andere Person.
--  * Wer verwarnt oder gesperrt wurde, sieht den Grund. Beide Seiten können bis 6 Monate nach der Entscheidung einmal Einspruch
--    einlegen. Über den Einspruch entscheidet möglichst jemand anderes aus dem Team.
--  * Dringende Gründe (Gefahr, Minderjährige, Straftat) stehen beim Team oben.
--  * Löschfristen nach der Entscheidung: Kopien der Nachrichten und Beschreibung bei verworfenen Meldungen nach 30 Tagen, bei
--    Maßnahmen nach 6 Monaten. Die Meldung selbst nach 6 bzw. 12 Monaten, bei laufender Sperre erst 6 Monate nach deren Ende.
--    Das Team kann Erledigtes früher löschen oder ausdrücklich aufbewahren (zum Beispiel für eine Anzeige).
-- Voraussetzung: 090. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Spalten und Einsprüche
-- ---------------------------------------------------------
alter table public.reports add column if not exists dringend boolean not null default false;
alter table public.reports add column if not exists begruendung text;
alter table public.reports add column if not exists aufbewahren boolean not null default false;
alter table public.reports add column if not exists inhalt_geloescht_am timestamptz;
alter table public.reports add column if not exists gelesen_am timestamptz; -- die meldende Person hat das Ergebnis gesehen
alter table public.reports drop constraint if exists reports_begruendung_check;
alter table public.reports add constraint reports_begruendung_check check (begruendung is null or char_length(begruendung) <= 2000);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index if not exists reports_erledigt_idx on public.reports (resolved_at) where resolved_at is not null;

create table if not exists public.report_appeals (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.reports(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  seite       text not null check (seite in ('gemeldet', 'meldend')),
  text        text not null check (char_length(btrim(text)) between 10 and 2000),
  status      text not null default 'offen' check (status in ('offen', 'stattgegeben', 'abgelehnt')),
  antwort     text check (antwort is null or char_length(antwort) between 1 and 2000),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (report_id, user_id)
);
create index if not exists report_appeals_status_idx on public.report_appeals (status, created_at);
create index if not exists report_appeals_user_idx on public.report_appeals (user_id);
alter table public.report_appeals enable row level security;
revoke all on public.report_appeals from public, anon, authenticated;

-- E-Mails zu Entscheidungen. Der Code öffnet den Einspruch ohne Anmeldung (gesperrte Konten können sich nicht anmelden);
-- er steht nur in der E-Mail an die Person, niemand sonst kann ihn lesen
create table if not exists public.konto_hinweise (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  report_id   uuid references public.reports(id) on delete cascade,
  art         text not null check (art in ('verwarnung', 'sperre', 'stattgegeben', 'abgelehnt')),
  bis         timestamptz,
  text        text,
  code        uuid not null default gen_random_uuid() unique,
  gesendet_am timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists konto_hinweise_offen_idx on public.konto_hinweise (id) where gesendet_am is null;
alter table public.konto_hinweise enable row level security;
revoke all on public.konto_hinweise from public, anon, authenticated;

create or replace function public.konto_hinweis_merken()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'user_bans' then
    insert into public.konto_hinweise (user_id, report_id, art, bis, text) values (new.user_id, new.report_id, 'sperre', new.banned_until, new.reason);
  elsif tg_table_name = 'user_warnings' then
    insert into public.konto_hinweise (user_id, report_id, art, text) values (new.user_id, new.report_id, 'verwarnung', new.text);
  elsif new.status <> 'offen' and old.status = 'offen' and new.seite = 'gemeldet' then
    insert into public.konto_hinweise (user_id, report_id, art, text) values (new.user_id, new.report_id, new.status, new.antwort);
  end if;
  return null;
end;
$$;
drop trigger if exists gsra_konto_hinweis on public.user_bans;
create trigger gsra_konto_hinweis after insert on public.user_bans for each row execute function public.konto_hinweis_merken();
drop trigger if exists gsra_konto_hinweis on public.user_warnings;
create trigger gsra_konto_hinweis after insert on public.user_warnings for each row execute function public.konto_hinweis_merken();
drop trigger if exists gsra_konto_hinweis on public.report_appeals;
create trigger gsra_konto_hinweis after update on public.report_appeals for each row execute function public.konto_hinweis_merken();

-- Nur für den Server: Wartendes abholen und im selben Schritt als verschickt vermerken
create or replace function public.konto_hinweise_lauf()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare _out jsonb;
begin
  with dran as (select h.id from public.konto_hinweise h where h.gesendet_am is null and h.created_at > now() - interval '3 days' order by h.id limit 20 for update skip locked),
       weg as (update public.konto_hinweise h set gesendet_am = now() from dran where h.id = dran.id returning h.*)
  select jsonb_agg(jsonb_build_object('id', g.id, 'user_id', g.user_id, 'name', coalesce(p.username, 'Fahrer'), 'art', g.art, 'bis', g.bis, 'grund', r.reason,
           'text', case when g.art = 'sperre' then coalesce(r.begruendung, g.text) else g.text end, 'code', g.code) order by g.id) into _out
    from weg g left join public.profiles p on p.id = g.user_id left join public.reports r on r.id = g.report_id;
  return coalesce(_out, '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------
-- 2) Neue Meldung: dringend? doppelt?
-- ---------------------------------------------------------
create or replace function public.reports_eingang()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.dringend := new.reason in ('Bedrohung oder Gefahr', 'Minderjährige in Gefahr', 'Straftat oder verbotene Inhalte');
  new.begruendung := null;
  new.aufbewahren := false;
  if new.reporter_id is not null and (select count(*) from public.reports r where r.reporter_id = new.reporter_id and r.reported_id = new.reported_id and r.status = 'offen') >= 5 then
    raise exception 'Zu dieser Person liegen schon mehrere Meldungen von dir vor. Wir kümmern uns darum.';
  end if;
  return new;
end;
$$;
drop trigger if exists gsra_reports_eingang on public.reports;
create trigger gsra_reports_eingang before insert on public.reports for each row execute function public.reports_eingang();

-- ---------------------------------------------------------
-- 3) Für die Beteiligten: eigene Meldungen, eigene Maßnahmen, Einspruch
-- ---------------------------------------------------------
-- Nur das Nötigste: Wer meldet, erfährt nicht, wie lange jemand gesperrt ist oder was sonst noch vorliegt
create or replace function public.meine_meldungen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'gemeldet', coalesce((select jsonb_agg(z.zeile order by z.am desc) from (
      select r.created_at as am, jsonb_build_object('id', r.id, 'am', r.created_at, 'grund', r.reason, 'wer', coalesce(p.username, 'Gelöschtes Konto'), 'wo', coalesce(r.scope, 'profil'),
               'stand', case r.status when 'offen' then 'offen' when 'verworfen' then 'kein_verstoss' else 'massnahme' end,
               'erledigt_am', r.resolved_at, 'neu', r.resolved_at is not null and r.gelesen_am is null,
               'einspruch', (select jsonb_build_object('status', a.status, 'antwort', a.antwort, 'am', a.created_at) from public.report_appeals a where a.report_id = r.id and a.user_id = r.reporter_id),
               'einspruch_moeglich', r.status = 'verworfen' and r.resolved_at > now() - interval '6 months' and not exists (select 1 from public.report_appeals a where a.report_id = r.id and a.user_id = r.reporter_id)) as zeile
        from public.reports r left join public.profiles p on p.id = r.reported_id
       where r.reporter_id = auth.uid() order by r.created_at desc limit 50) z), '[]'::jsonb),
    'massnahmen', coalesce((select jsonb_agg(z.zeile order by z.am desc) from (
      select w.created_at as am, jsonb_build_object('art', 'verwarnung', 'am', w.created_at, 'text', w.text, 'meldung', w.report_id, 'grund', r.reason,
               'einspruch', (select jsonb_build_object('status', a.status, 'antwort', a.antwort, 'am', a.created_at) from public.report_appeals a where a.report_id = w.report_id and a.user_id = w.user_id),
               'einspruch_moeglich', r.id is not null and r.status <> 'offen' and w.created_at > now() - interval '6 months' and not exists (select 1 from public.report_appeals a where a.report_id = w.report_id and a.user_id = w.user_id)) as zeile
        from public.user_warnings w left join public.reports r on r.id = w.report_id where w.user_id = auth.uid()
      union all
      select b.created_at, jsonb_build_object('art', 'sperre', 'am', b.created_at, 'bis', b.banned_until, 'aufgehoben_am', b.lifted_at, 'text', coalesce(r.begruendung, b.reason), 'meldung', b.report_id, 'grund', coalesce(r.reason, b.reason),
               'einspruch', (select jsonb_build_object('status', a.status, 'antwort', a.antwort, 'am', a.created_at) from public.report_appeals a where a.report_id = b.report_id and a.user_id = b.user_id),
               'einspruch_moeglich', r.id is not null and b.lifted_at is null and b.created_at > now() - interval '6 months' and not exists (select 1 from public.report_appeals a where a.report_id = b.report_id and a.user_id = b.user_id))
        from public.user_bans b left join public.reports r on r.id = b.report_id where b.user_id = auth.uid()) z), '[]'::jsonb))
   where auth.uid() is not null;
$$;

create or replace function public.meldungen_gelesen()
returns void
language sql
security definer
set search_path = public
as $$
  update public.reports set gelesen_am = now() where reporter_id = auth.uid() and resolved_at is not null and gelesen_am is null;
$$;
-- Gibt es ein neues Ergebnis? (für den Punkt am Menü)
create or replace function public.meldung_neu()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.reports where reporter_id = auth.uid() and gelesen_am is null and resolved_at > now() - interval '30 days');
$$;

-- Absichtlich auch für gesperrte Konten: Gerade sie müssen widersprechen können
create or replace function public.einspruch_eintragen(_me uuid, _meldung uuid, _text text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _r     public.reports%rowtype;
  _seite text;
  _id    uuid;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  select * into _r from public.reports where id = _meldung and _me in (reporter_id, reported_id);
  if _r.id is null then raise exception 'Diese Meldung gibt es nicht mehr.'; end if;
  _seite := case when _r.reported_id = _me then 'gemeldet' else 'meldend' end;
  if _r.status = 'offen' then raise exception 'Über diese Meldung ist noch nicht entschieden.'; end if;
  if _seite = 'meldend' and _r.status <> 'verworfen' then raise exception 'Deiner Meldung wurde schon gefolgt.'; end if;
  -- Die gemeldete Person erfährt von einer verworfenen Meldung nichts
  if _seite = 'gemeldet' and not exists (select 1 from public.user_warnings w where w.report_id = _r.id and w.user_id = _me)
     and not exists (select 1 from public.user_bans b where b.report_id = _r.id and b.user_id = _me) then raise exception 'Diese Meldung gibt es nicht mehr.'; end if;
  if _r.resolved_at < now() - interval '6 months' then raise exception 'Einspruch ist nur bis 6 Monate nach der Entscheidung möglich.'; end if;
  if char_length(btrim(coalesce(_text, ''))) not between 10 and 2000 then raise exception 'Bitte begründe deinen Einspruch mit 10 bis 2.000 Zeichen.'; end if;
  if exists (select 1 from public.report_appeals where report_id = _r.id and user_id = _me) then raise exception 'Du hast hier schon Einspruch eingelegt.'; end if;
  insert into public.report_appeals (report_id, user_id, seite, text) values (_r.id, _me, _seite, btrim(_text)) returning id into _id;
  return _id;
end;
$$;

create or replace function public.einspruch_einlegen(_meldung uuid, _text text)
returns uuid
language sql
security definer
set search_path = public
as $$ select public.einspruch_eintragen(auth.uid(), _meldung, _text); $$;

-- Ohne Anmeldung, mit dem Code aus der E-Mail (122 zufällige Bit, 6 Monate gültig)
create or replace function public.einspruch_ansehen(_code uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('art', h.art, 'am', h.created_at, 'bis', h.bis, 'grund', r.reason, 'text', case when h.art = 'sperre' then coalesce(r.begruendung, h.text) else h.text end,
           'einspruch', (select jsonb_build_object('status', a.status, 'antwort', a.antwort, 'am', a.created_at) from public.report_appeals a where a.report_id = h.report_id and a.user_id = h.user_id),
           'einspruch_moeglich', r.status in ('verwarnt', 'gesperrt') and not exists (select 1 from public.report_appeals a where a.report_id = h.report_id and a.user_id = h.user_id))
    from public.konto_hinweise h join public.reports r on r.id = h.report_id
   where h.code = _code and h.art in ('verwarnung', 'sperre') and h.created_at > now() - interval '6 months';
$$;
create or replace function public.einspruch_mit_code(_code uuid, _text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _h public.konto_hinweise%rowtype;
begin
  select * into _h from public.konto_hinweise where code = _code and art in ('verwarnung', 'sperre') and report_id is not null and created_at > now() - interval '6 months';
  if _h.id is null then raise exception 'Dieser Link gilt nicht mehr.'; end if;
  perform public.einspruch_eintragen(_h.user_id, _h.report_id, _text);
end;
$$;

-- ---------------------------------------------------------
-- 4) Für das Moderationsteam
-- ---------------------------------------------------------
-- Entscheiden und begründen in einem Schritt. Die eigentliche Arbeit machen die bekannten Funktionen mit ihren Grenzen
create or replace function public.admin_meldung_entscheiden(_report_id uuid, _art text, _tage integer default null, _text text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _b text := nullif(btrim(coalesce(_text, '')), '');
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  if _art in ('verwarnen', 'sperren') and char_length(coalesce(_b, '')) < 10 then raise exception 'Bitte begründe die Entscheidung mit mindestens 10 Zeichen. Die Person bekommt den Text zu sehen.'; end if;
  if char_length(_b) > 2000 then raise exception 'Die Begründung darf höchstens 2.000 Zeichen haben.'; end if;
  if _art = 'verwarnen' then perform public.admin_warn_user(_report_id, _b);
  elsif _art = 'sperren' then perform public.admin_ban_user(_report_id, _tage);
  elsif _art = 'verwerfen' then perform public.admin_dismiss_report(_report_id);
  else raise exception 'Unbekannte Entscheidung.'; end if;
  update public.reports set begruendung = _b where id = _report_id;
end;
$$;

create or replace function public.admin_einsprueche()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'meldung', a.report_id, 'wer', a.user_id, 'wer_name', p.username, 'seite', a.seite, 'text', a.text, 'am', a.created_at, 'status', a.status, 'antwort', a.antwort,
      'entschieden_von', r.resolved_by, 'entschieden_von_name', t.username, 'grund', r.reason, 'ergebnis', r.status, 'begruendung', r.begruendung) order by a.status = 'offen' desc, a.created_at)
    from public.report_appeals a join public.reports r on r.id = a.report_id left join public.profiles p on p.id = a.user_id left join public.profiles t on t.id = r.resolved_by
   where a.status = 'offen' or a.resolved_at > now() - interval '14 days'), '[]'::jsonb);
end;
$$;

-- Stattgeben hebt Verwarnung oder Sperre auf; bei einem Einspruch der meldenden Person wird die Meldung wieder geöffnet
create or replace function public.admin_einspruch_entscheiden(_id uuid, _stattgeben boolean, _antwort text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _a public.report_appeals%rowtype;
  _r public.reports%rowtype;
  _t text := btrim(coalesce(_antwort, ''));
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  if char_length(_t) not between 10 and 2000 then raise exception 'Bitte antworte mit 10 bis 2.000 Zeichen.'; end if;
  select * into _a from public.report_appeals where id = _id and status = 'offen' for update;
  if _a.id is null then raise exception 'Dieser Einspruch ist schon entschieden.'; end if;
  if _a.user_id = auth.uid() then raise exception 'Über den eigenen Einspruch entscheidet jemand anderes.'; end if;
  select * into _r from public.reports where id = _a.report_id for update;
  if coalesce(_stattgeben, false) then
    if _a.seite = 'gemeldet' then
      if exists (select 1 from public.user_bans where report_id = _r.id and lifted_at is null) then perform public.admin_lift_ban(_r.reported_id); end if;
      delete from public.user_warnings where report_id = _r.id and user_id = _r.reported_id;
      update public.reports set status = 'verworfen', begruendung = _t where id = _r.id;
    else
      update public.reports set status = 'offen', resolved_by = null, resolved_at = null, gelesen_am = null where id = _r.id;
    end if;
  end if;
  update public.report_appeals set status = case when coalesce(_stattgeben, false) then 'stattgegeben' else 'abgelehnt' end, antwort = _t, resolved_by = auth.uid(), resolved_at = now() where id = _id;
  insert into public.moderation_log (actor_id, action, target_user, report_id, details)
    values (auth.uid(), case when coalesce(_stattgeben, false) then 'einspruch_ja' else 'einspruch_nein' end, _a.user_id, _r.id, jsonb_build_object('seite', _a.seite));
end;
$$;

create or replace function public.admin_meldung_aufbewahren(_report_id uuid, _an boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  update public.reports set aufbewahren = coalesce(_an, false) where id = _report_id;
  if not found then raise exception 'Diese Meldung gibt es nicht mehr.'; end if;
  insert into public.moderation_log (actor_id, action, report_id) values (auth.uid(), case when _an then 'meldung_aufbewahrt' else 'meldung_freigegeben' end, _report_id);
end;
$$;

-- Erledigtes sofort löschen. Laufende Sperren brauchen ihren Grund, offene Einsprüche ihre Unterlagen
create or replace function public.admin_meldung_loeschen(_report_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _r public.reports%rowtype;
begin
  if not public.is_moderator() then raise exception 'Nur für das Moderationsteam.'; end if;
  select * into _r from public.reports where id = _report_id for update;
  if _r.id is null then raise exception 'Diese Meldung gibt es nicht mehr.'; end if;
  if _r.status = 'offen' then raise exception 'Bitte entscheide zuerst über die Meldung.'; end if;
  if _r.aufbewahren then raise exception 'Diese Meldung wird aufbewahrt. Gib sie zuerst frei.'; end if;
  if exists (select 1 from public.report_appeals where report_id = _r.id and status = 'offen') then raise exception 'Hier ist noch ein Einspruch offen.'; end if;
  if exists (select 1 from public.user_bans b where b.report_id = _r.id and b.lifted_at is null and (b.banned_until is null or b.banned_until > now())) then raise exception 'Die Sperre läuft noch. Solange bleibt ihr Grund gespeichert.'; end if;
  insert into public.moderation_log (actor_id, action, report_id, details) values (auth.uid(), 'meldung_geloescht', _r.id, jsonb_build_object('grund', _r.reason, 'ergebnis', _r.status));
  delete from public.reports where id = _r.id;
end;
$$;

-- ---------------------------------------------------------
-- 5) Löschfristen: einmal am Tag
-- ---------------------------------------------------------
create or replace function public.meldungen_aufraeumen()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare _inhalte integer; _ganz integer; _warnungen integer;
begin
  update public.reports r
     set context = '[]'::jsonb, details = null, message_ids = null, message_id = null, window_from = null, window_to = null, window_chat_id = null, chat_id = null, inhalt_geloescht_am = now()
   where r.inhalt_geloescht_am is null and not r.aufbewahren and r.status <> 'offen'
     and r.resolved_at < now() - case when r.status = 'verworfen' then interval '30 days' else interval '6 months' end
     and not exists (select 1 from public.report_appeals a where a.report_id = r.id and a.status = 'offen');
  get diagnostics _inhalte = row_count;
  delete from public.reports r
   where not r.aufbewahren and r.status <> 'offen'
     and r.resolved_at < now() - case when r.status = 'verworfen' then interval '6 months' else interval '12 months' end
     and not exists (select 1 from public.report_appeals a where a.report_id = r.id and a.status = 'offen')
     and not exists (select 1 from public.user_bans b where b.report_id = r.id and coalesce(b.lifted_at, b.banned_until, 'infinity'::timestamptz) > now() - interval '6 months');
  get diagnostics _ganz = row_count;
  -- Alte Verwarnungen verfallen; ungelesene bleiben, bis sie gelesen sind
  delete from public.user_warnings where created_at < now() - interval '12 months' and acknowledged_at is not null;
  get diagnostics _warnungen = row_count;
  delete from public.konto_hinweise where created_at < now() - interval '6 months';
  return jsonb_build_object('inhalte', _inhalte, 'meldungen', _ganz, 'verwarnungen', _warnungen);
end;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
      'konto_hinweis_merken', 'konto_hinweise_lauf', 'einspruch_eintragen', 'einspruch_ansehen', 'einspruch_mit_code', 'reports_eingang', 'meine_meldungen', 'meldungen_gelesen', 'meldung_neu', 'einspruch_einlegen', 'admin_meldung_entscheiden', 'admin_einsprueche', 'admin_einspruch_entscheiden', 'admin_meldung_aufbewahren', 'admin_meldung_loeschen', 'meldungen_aufraeumen') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('reports_eingang', 'meldungen_aufraeumen', 'konto_hinweis_merken', 'konto_hinweise_lauf', 'einspruch_eintragen') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.proname in ('einspruch_ansehen', 'einspruch_mit_code') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
  begin
    grant execute on function public.konto_hinweise_lauf() to service_role;
  exception when undefined_object then null; -- im Nachbau ohne Rolle service_role
  end;
  -- E-Mails: alle 5 Minuten, aber nur, wenn wirklich etwas wartet (öffentlicher Schlüssel wie in 042)
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    if exists (select 1 from cron.job where jobname = 'gsra-konto-hinweise') then perform cron.unschedule('gsra-konto-hinweise'); end if;
    perform cron.schedule('gsra-konto-hinweise', '2-59/5 * * * *', format($cmd$
      select net.http_post(
        url := 'https://mqqyvpmddaastacldbyy.supabase.co/functions/v1/konto-hinweise',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer %1$s', 'apikey', '%1$s'),
        body := '{}'::jsonb, timeout_milliseconds := 25000)
      where exists (select 1 from public.konto_hinweise where gesendet_am is null and created_at > now() - interval '3 days')
    $cmd$, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xcXl2cG1kZGFhc3RhY2xkYnl5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0MzAzNzUsImV4cCI6MjEwMzAwNjM3NX0.OWY2FUS7n9Jw-6FP0Hp1B9aY6AUAkEpZ6Xd7MpS0GLI'));
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'gsra-meldungen-aufraeumen') then perform cron.unschedule('gsra-meldungen-aufraeumen'); end if;
    perform cron.schedule('gsra-meldungen-aufraeumen', '53 3 * * *', 'select public.meldungen_aufraeumen()');
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Meldesystem 092' as pruefung,
       case when (select relrowsecurity from pg_class where oid = 'public.report_appeals'::regclass)
             and exists (select 1 from pg_trigger where tgname = 'gsra_reports_eingang' and tgenabled <> 'D')
             and has_function_privilege('authenticated', 'public.einspruch_einlegen(uuid, text)', 'execute')
             and not has_function_privilege('anon', 'public.einspruch_einlegen(uuid, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.meldungen_aufraeumen()', 'execute')
             and not has_function_privilege('authenticated', 'public.konto_hinweise_lauf()', 'execute')
             and not has_function_privilege('anon', 'public.einspruch_eintragen(uuid, uuid, text)', 'execute')
             and has_function_privilege('anon', 'public.einspruch_mit_code(uuid, text)', 'execute')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Erledigte Meldungen, die heute Nacht ihre Nachrichten-Kopien verlieren',
       (select count(*) from public.reports r where r.status <> 'offen' and not r.aufbewahren and r.inhalt_geloescht_am is null and r.resolved_at < now() - case when r.status = 'verworfen' then interval '30 days' else interval '6 months' end)::text;
