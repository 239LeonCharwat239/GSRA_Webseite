-- =========================================================
-- GSRA – 084: Anrufe über den Vermittler – fester Rahmen je Abo-Stufe (Wunsch 30.12.)
-- =========================================================
--  * Anrufe laufen direkt zwischen den Geräten: kostenlos, unbegrenzt, nichts wird gespeichert. Nur wenn ein Netz keine
--    direkte Verbindung zulässt (oder in öffentlichen Gruppen, damit Adressen verborgen bleiben), läuft ein Anruf über
--    den Vermittler. Das kostet je übertragenem Gigabyte.
--  * Je Person und Monat gibt es dafür einen Rahmen, passend zur Stufe. Gezählt wird, was das eigene Gerät sendet.
--    Ab 80 % geht nur noch Ton, ab 100 % gibt es keine neuen Zugangsdaten; direkte Anrufe gehen immer.
--  * Alle kostenlosen Konten zusammen bleiben unter einem Topf, der in der Freimenge des Anbieters liegt (1.000 GB).
--  * Zugangsdaten gibt es nur im laufenden Anruf, höchstens 12 in 10 Minuten und 60 am Tag je Person.
--  * Ändern: Werte in gsra_werte („anruf_mb_…“). Alles aus: anruf_relay = 0.
-- Voraussetzung: 081. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Tabellen – erreichbar nur über die Funktionen unten
-- ---------------------------------------------------------
create table if not exists public.anruf_vermittlung (
  user_id    uuid not null references auth.users(id) on delete cascade,
  monat      date not null,
  kb         bigint not null default 0,                    -- über den Vermittler gesendet
  kennung    uuid not null default gen_random_uuid(),      -- steht beim Anbieter statt Name oder Konto
  tag        date not null default current_date,
  am_tag     integer not null default 0,                   -- Zugangsdaten an diesem Tag
  fenster_ab timestamptz not null default now(),
  im_fenster integer not null default 0,                   -- … und in den letzten 10 Minuten
  primary key (user_id, monat)
);
create index if not exists anruf_vermittlung_monat_idx on public.anruf_vermittlung (monat);

-- Summen je Monat, ohne Personen
create table if not exists public.anruf_vermittlung_monat (
  monat   date primary key,
  frei_kb bigint not null default 0,
  abo_kb  bigint not null default 0
);

alter table public.anruf_vermittlung enable row level security;
alter table public.anruf_vermittlung_monat enable row level security;
revoke all on public.anruf_vermittlung from public, anon, authenticated;
revoke all on public.anruf_vermittlung_monat from public, anon, authenticated;

insert into public.gsra_werte (name, zahl, notiz) values
  ('anruf_mb_paddock', 1000, 'Anrufe über den Vermittler: MB je Monat für kostenlose Konten'),
  ('anruf_mb_pole', 8000, 'Anrufe über den Vermittler: MB je Monat mit Pole (8 GB kosten rund 0,36 €)'),
  ('anruf_mb_alliance', 8000, 'Anrufe über den Vermittler: MB je Monat und Person im Alliance-Team'),
  ('anruf_mb_frei_topf', 700000, 'Anrufe über den Vermittler: MB je Monat für alle kostenlosen Konten zusammen (Freimenge des Anbieters: 1.000.000)')
on conflict (name) do nothing;

-- ---------------------------------------------------------
-- 2) Was ist noch drin? 2 = Ton und Bild, 1 = nur Ton, 0 = nichts mehr über den Vermittler
-- ---------------------------------------------------------
create or replace function public.anruf_vermittlung_stufe(_user uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _monat date := date_trunc('month', now() at time zone 'utc')::date;
  _plan  text := public.plan_of(_user);
  _kb    numeric;
  _max   numeric;
begin
  _max := 1000 * case _plan when 'alliance' then public.gsra_wert('anruf_mb_alliance', 0) when 'pole' then public.gsra_wert('anruf_mb_pole', 0) else public.gsra_wert('anruf_mb_paddock', 0) end;
  if _plan = 'paddock' and coalesce((select m.frei_kb from public.anruf_vermittlung_monat m where m.monat = _monat), 0) >= 1000 * public.gsra_wert('anruf_mb_frei_topf', 0) then return 0; end if;
  _kb := coalesce((select v.kb from public.anruf_vermittlung v where v.user_id = _user and v.monat = _monat), 0);
  return case when _kb >= _max then 0 when _kb >= _max * 0.8 then 1 else 2 end;
end;
$$;

-- ---------------------------------------------------------
-- 3) Darf ich jetzt Zugangsdaten bekommen? Fragt die Server-Funktion „anruf-verbindung“ im Namen der angemeldeten Person
-- ---------------------------------------------------------
create or replace function public.anruf_weg_holen()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _monat date := date_trunc('month', now() at time zone 'utc')::date;
  _tag   date := (now() at time zone 'utc')::date;
  _stufe integer;
  _z     public.anruf_vermittlung%rowtype;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if public.gsra_wert('anruf_relay', 0) < 1 then return jsonb_build_object('ok', false, 'grund', 'aus'); end if;
  if not exists (select 1 from public.anruf_teilnehmer t join public.anrufe a on a.id = t.anruf_id
                  where t.user_id = _me and t.dabei and t.zuletzt > now() - interval '90 seconds' and a.ended_at is null) then
    return jsonb_build_object('ok', false, 'grund', 'kein_anruf');
  end if;
  insert into public.anruf_vermittlung (user_id, monat) values (_me, _monat) on conflict (user_id, monat) do nothing;
  update public.anruf_vermittlung
     set am_tag     = case when tag = _tag then am_tag + 1 else 1 end,
         tag        = _tag,
         im_fenster = case when fenster_ab > now() - interval '10 minutes' then im_fenster + 1 else 1 end,
         fenster_ab = case when fenster_ab > now() - interval '10 minutes' then fenster_ab else now() end
   where user_id = _me and monat = _monat returning * into _z;
  if _z.im_fenster > 12 or _z.am_tag > 60 then return jsonb_build_object('ok', false, 'grund', 'zu_oft'); end if;
  _stufe := public.anruf_vermittlung_stufe(_me);
  if _stufe < 1 then return jsonb_build_object('ok', false, 'grund', 'spaeter'); end if;
  delete from public.anruf_vermittlung where user_id = _me and monat < _monat - interval '2 months'; -- alte Zahlen braucht niemand
  return jsonb_build_object('ok', true, 'bild', _stufe >= 2, 'kennung', _z.kennung);
end;
$$;

-- ---------------------------------------------------------
-- 4) Das Gerät meldet, was es über den Vermittler gesendet hat. Antwort: was noch drin ist (2, 1, 0)
--    Ein verändertes Programm könnte zu wenig melden. Dagegen: kurzlebige Zugangsdaten, Grenzen je Tag, eigene Kennung
--    beim Anbieter und der Schalter anruf_relay.
-- ---------------------------------------------------------
create or replace function public.anruf_vermittelt(_anruf uuid, _sitzung uuid, _mb numeric)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _me    uuid := auth.uid();
  _monat date := date_trunc('month', now() at time zone 'utc')::date;
  _frei  boolean;
  _neu   bigint := round(1000 * least(500, greatest(0, coalesce(_mb, 0))))::bigint; -- höchstens 500 MB je Meldung
  _alt   bigint;
  _grenze bigint;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _anruf and t.user_id = _me and t.sitzung = _sitzung and t.zuletzt > now() - interval '3 minutes') then
    raise exception 'Du bist gerade in keinem Anruf.';
  end if;
  if _neu > 0 then
    _frei := public.plan_of(_me) = 'paddock';
    insert into public.anruf_vermittlung (user_id, monat) values (_me, _monat) on conflict (user_id, monat) do nothing;
    select v.kb into _alt from public.anruf_vermittlung v where v.user_id = _me and v.monat = _monat for update;
    update public.anruf_vermittlung set kb = _alt + _neu where user_id = _me and monat = _monat;
    -- Eine einzelne Person kann den gemeinsamen Topf höchstens um das Doppelte ihres Rahmens füllen
    _grenze := 2000 * public.gsra_wert('anruf_mb_paddock', 0);
    if not _frei or _alt < _grenze then
      insert into public.anruf_vermittlung_monat as m (monat, frei_kb, abo_kb) values (_monat, case when _frei then _neu else 0 end, case when _frei then 0 else _neu end)
        on conflict (monat) do update set frei_kb = m.frei_kb + excluded.frei_kb, abo_kb = m.abo_kb + excluded.abo_kb;
    end if;
  end if;
  return public.anruf_vermittlung_stufe(_me);
end;
$$;

-- ---------------------------------------------------------
-- 5) Kostenübersicht: dazu die Anrufe
-- ---------------------------------------------------------
create or replace function public.kosten_uebersicht()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _tag date := (now() at time zone 'utc')::date;
begin
  if not public.is_site_admin() then raise exception 'Nur für Admins mit Zwei-Faktor-Anmeldung.'; end if;
  return jsonb_build_object(
    'konten',      (select count(*) from public.profiles),
    'aktiv',       (select count(*) from public.user_presence where last_seen_at > now() - interval '30 days'),
    'pole',        (select count(*) from public.user_plans where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days')),
    'alliance',    (select count(*) from public.teams where status in ('active', 'past_due') and (current_period_end is null or current_period_end > now() - interval '3 days')),
    'personen',    (select count(*) from public.team_members m join public.teams t on t.id = m.team_id
                     where t.status in ('active', 'past_due') and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')),
    'proben',      (select count(*) from public.app_proben where ende > now()),
    'proben_ende', (select count(*) from public.app_proben where ende <= now()),
    'proben_neu',  (select count(*) from public.app_proben where beginn > now() - interval '30 days'),
    -- von den beendeten Probezeiten: Wer hat heute ein Abo (selbst oder im Team)?
    'proben_abo',  (select count(*) from public.app_proben p where p.ende <= now()
                     and (exists (select 1 from public.user_plans u where u.user_id = p.user_id and u.status in ('active', 'past_due'))
                       or exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id where m.user_id = p.user_id and t.status in ('active', 'past_due')))),
    'ki_frei_usd', (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag > _tag - 30),
    'ki_probe_usd', (select coalesce(sum(probe_usd), 0) from public.race_engineer_daily where tag > _tag - 30),
    'ki_usd',      (select coalesce(sum(usd), 0) from public.race_engineer_costs where tag > _tag - 30),
    'ki_heute',    (select coalesce(sum(frei_usd), 0) from public.race_engineer_daily where tag = _tag),
    'topf_heute',  (select l.usd + coalesce((select d.abos from public.race_engineer_daily d where d.tag = _tag), 0) * public.gsra_wert('ki_frei_je_abo', 0)
                      from public.race_engineer_limits l where l.name = 'paddock_tag'),
    'probe_heute', (select coalesce(sum(probe_usd), 0) from public.race_engineer_daily where tag = _tag),
    'probe_topf_heute', (select t.usd from public.race_engineer_pot_probe(_tag) t),
    'dateien',     (select coalesce(jsonb_object_agg(b.bucket_id, b.gb), '{}'::jsonb)
                      from (select o.bucket_id, round(sum(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::numeric else 0 end) / 1073741824, 4) as gb
                              from storage.objects o group by o.bucket_id) b),
    'datenbank_gb', round(pg_database_size(current_database()) / 1073741824.0, 4),
    -- Anrufe über den Vermittler in diesem Kalendermonat (direkte Anrufe kosten nichts und stehen nirgends)
    'anruf_an',        public.gsra_wert('anruf_relay', 0) >= 1,
    'anruf_frei_gb',   coalesce((select round(m.frei_kb / 1000000.0, 3) from public.anruf_vermittlung_monat m where m.monat = date_trunc('month', _tag)::date), 0),
    'anruf_abo_gb',    coalesce((select round(m.abo_kb / 1000000.0, 3) from public.anruf_vermittlung_monat m where m.monat = date_trunc('month', _tag)::date), 0),
    'anruf_topf_gb',   round(public.gsra_wert('anruf_mb_frei_topf', 0) / 1000.0, 1),
    'anruf_personen',  (select count(*) from public.anruf_vermittlung v where v.monat = date_trunc('month', _tag)::date and v.kb > 0));
end;
$$;

-- ---------------------------------------------------------
-- 6) Rechte der Funktionen
-- ---------------------------------------------------------
revoke execute on function public.anruf_vermittlung_stufe(uuid) from public, anon, authenticated;
revoke execute on function public.anruf_weg_holen() from public, anon;
grant execute on function public.anruf_weg_holen() to authenticated;
revoke execute on function public.anruf_vermittelt(uuid, uuid, numeric) from public, anon;
grant execute on function public.anruf_vermittelt(uuid, uuid, numeric) to authenticated;
revoke execute on function public.kosten_uebersicht() from public, anon;
grant execute on function public.kosten_uebersicht() to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Anrufe über den Vermittler 084' as pruefung,
       case when to_regprocedure('public.anruf_weg_holen()') is not null
             and to_regprocedure('public.anruf_vermittelt(uuid, uuid, numeric)') is not null
             and pg_get_functiondef('public.kosten_uebersicht()'::regprocedure) like '%anruf_topf_gb%'
             and (select count(*) from public.gsra_werte where name in ('anruf_mb_paddock', 'anruf_mb_pole', 'anruf_mb_alliance', 'anruf_mb_frei_topf') and zahl > 0) = 4
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabellen nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when not has_table_privilege('authenticated', 'public.anruf_vermittlung', 'select')
             and not has_table_privilege('authenticated', 'public.anruf_vermittlung', 'update')
             and not has_table_privilege('authenticated', 'public.anruf_vermittlung_monat', 'select')
             and not has_function_privilege('authenticated', 'public.anruf_vermittlung_stufe(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.anruf_weg_holen()', 'execute')
             and not has_function_privilege('anon', 'public.anruf_vermittelt(uuid, uuid, numeric)', 'execute')
            then 'ja' else 'NEIN' end
union all
select 'Kostenlose Konten zusammen bleiben in der Freimenge des Anbieters (' || round(public.gsra_wert('anruf_mb_frei_topf', 0) / 1000) || ' von 1000 GB)',
       case when public.gsra_wert('anruf_mb_frei_topf', 0) < 1000000 then 'ja' else 'NEIN' end;
