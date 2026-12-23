-- =========================================================
-- GSRA 074: Renndauer im Rennkalender, Rundenvergleich an der Coaching-Buchung (Wunsch 23.12.2026)
--
-- 1) events.dauer_min: Renndauer in Minuten (freiwillig). Damit legt der Knopf „Stint-Plan“ im Rennkalender einen
--    fertigen Plan mit der richtigen Dauer an. Schreiben dürfen weiter nur Admins und Moderation (Regeln aus 006/022).
-- 2) coaching_vergleiche: Der Käufer hängt einen seiner geteilten Vergleiche (069) an seine Buchung.
--    * Nur über geprüfte Funktionen; die Tabelle selbst ist für niemanden direkt erreichbar.
--    * Anhängen darf nur, wer gebucht hat UND den Vergleich selbst geteilt hat; ein Vergleich je Buchung.
--    * Sehen dürfen ihn nur Käufer und Coach dieser Buchung – auch die Moderation nicht.
--    * Der geteilte Vergleich bleibt bis 30 Tage nach dem Termin erhalten (höchstens 120 Tage), sonst wäre er vor
--      einem späten Termin schon gelöscht.
-- Braucht 024 (Coaching) und 069 (Vergleich teilen). Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

-- ---------------------------------------------------------
-- 1) Renndauer
-- ---------------------------------------------------------
alter table public.events add column if not exists dauer_min integer;
alter table public.events drop constraint if exists events_dauer_min;
alter table public.events add constraint events_dauer_min check (dauer_min is null or dauer_min between 5 and 2000);

-- ---------------------------------------------------------
-- 2) Vergleich an der Buchung
-- ---------------------------------------------------------
-- Beim Teilen bleiben es 30 Tage (Standardwert der Spalte); nur das Anhängen an eine Buchung verlängert
alter table public.vergleich_freigaben drop constraint if exists vergleich_freigaben_frist;
alter table public.vergleich_freigaben add constraint vergleich_freigaben_frist check (gueltig_bis <= created_at + interval '121 days');

create table if not exists public.coaching_vergleiche (
  booking_id uuid primary key references public.coaching_bookings (id) on delete cascade,
  vergleich_id uuid not null references public.vergleich_freigaben (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists coaching_vergleiche_vergleich on public.coaching_vergleiche (vergleich_id);

alter table public.coaching_vergleiche enable row level security;
revoke all on public.coaching_vergleiche from public, anon, authenticated;

drop policy if exists "Gesperrte Konten haben keinen Zugriff" on public.coaching_vergleiche;
create policy "Gesperrte Konten haben keinen Zugriff" on public.coaching_vergleiche
  as restrictive for all to authenticated
  using (not (select public.is_banned())) with check (not (select public.is_banned()));
drop policy if exists "GSRA Zwei-Faktor erforderlich" on public.coaching_vergleiche;
create policy "GSRA Zwei-Faktor erforderlich" on public.coaching_vergleiche
  as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

-- Anhängen (oder mit _vergleich = null wieder abnehmen). Liefert, bis wann der Vergleich sichtbar bleibt.
create or replace function public.coaching_vergleich_setzen(_booking uuid, _vergleich uuid)
returns timestamptz
language plpgsql
volatile security definer
set search_path = public
as $$
declare
  _me uuid := auth.uid();
  _b  public.coaching_bookings;
  _f  record;
  _bis timestamptz;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  select * into _b from public.coaching_bookings b where b.id = _booking and b.buyer_id = _me;
  -- nicht vorhanden und fremd: dieselbe Meldung (verrät nichts)
  if _b.id is null then raise exception 'Diese Coaching-Buchung gibt es nicht.'; end if;
  if _b.status not in ('angefragt', 'angenommen', 'bezahlt') then
    raise exception 'An diese Buchung lässt sich kein Vergleich mehr anhängen.';
  end if;
  if _vergleich is null then
    delete from public.coaching_vergleiche v where v.booking_id = _b.id;
    return null;
  end if;
  select f.id, f.created_at, f.gueltig_bis into _f from public.vergleich_freigaben f
    where f.id = _vergleich and f.user_id = _me and f.gueltig_bis > now() for update;
  if _f.id is null then raise exception 'Dieser Vergleich ist nicht (mehr) verfügbar.'; end if;
  _bis := greatest(_f.gueltig_bis,
                   least(greatest(coalesce(_b.scheduled_at, now() + interval '30 days'), now()) + interval '30 days',
                         _f.created_at + interval '120 days'));
  update public.vergleich_freigaben f set gueltig_bis = _bis where f.id = _f.id and f.gueltig_bis <> _bis;
  insert into public.coaching_vergleiche (booking_id, vergleich_id) values (_b.id, _f.id)
    on conflict (booking_id) do update set vergleich_id = excluded.vergleich_id, created_at = now();
  return _bis;
end;
$$;
revoke execute on function public.coaching_vergleich_setzen(uuid, uuid) from public, anon;
grant execute on function public.coaching_vergleich_setzen(uuid, uuid) to authenticated;

-- Angehängte Vergleiche der eigenen Buchungen (als Käufer oder Coach) – ohne Rundendaten
create or replace function public.coaching_vergleiche_meine()
returns table (booking_id uuid, vergleich_id uuid, strecke text, fahrzeug text, ref_zeit double precision, du_zeit double precision,
               gueltig_bis timestamptz, notizen integer)
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query select b.id, f.id, f.strecke, f.fahrzeug, f.ref_zeit, f.du_zeit, f.gueltig_bis,
      (select count(*)::integer from public.vergleich_notizen n where n.freigabe_id = f.id)
    from public.coaching_vergleiche v
    join public.coaching_bookings b on b.id = v.booking_id
    join public.vergleich_freigaben f on f.id = v.vergleich_id
    where auth.uid() in (b.buyer_id, b.coach_id) and b.status in ('angefragt', 'angenommen', 'bezahlt', 'erledigt') and f.gueltig_bis > now()
    order by b.created_at desc
    limit 200;
end;
$$;
revoke execute on function public.coaching_vergleiche_meine() from public, anon;
grant execute on function public.coaching_vergleiche_meine() to authenticated;

-- Für den „Teilen“-Dialog der App: eigene offene Buchungen, an die man den Vergleich hängen kann
create or replace function public.coaching_vergleich_ziele()
returns table (booking_id uuid, titel text, coach text, termin timestamptz, vergleich_id uuid)
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if not public.mfa_ok() then raise exception 'Bitte bestätige zuerst deinen Zwei-Faktor-Code.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  return query select b.id, b.offer_title, (select p.username from public.profiles p where p.id = b.coach_id), b.scheduled_at,
      (select v.vergleich_id from public.coaching_vergleiche v where v.booking_id = b.id)
    from public.coaching_bookings b
    where b.buyer_id = auth.uid() and b.status in ('angefragt', 'angenommen', 'bezahlt')
      and (b.scheduled_at is null or b.scheduled_at > now() - interval '7 days')
    order by b.scheduled_at nulls last, b.created_at desc
    limit 20;
end;
$$;
revoke execute on function public.coaching_vergleich_ziele() from public, anon;
grant execute on function public.coaching_vergleich_ziele() to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Rennkalender und Coaching-Vergleich 074' as pruefung,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'dauer_min')
             and to_regprocedure('public.coaching_vergleich_setzen(uuid, uuid)') is not null
             and to_regprocedure('public.coaching_vergleiche_meine()') is not null
             and to_regprocedure('public.coaching_vergleich_ziele()') is not null
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabelle nur über Funktionen erreichbar, Gäste ausgeschlossen',
       case when (select relrowsecurity from pg_class where oid = 'public.coaching_vergleiche'::regclass)
             and not has_table_privilege('authenticated', 'public.coaching_vergleiche', 'select')
             and not has_table_privilege('authenticated', 'public.coaching_vergleiche', 'insert')
             and not has_table_privilege('anon', 'public.coaching_vergleiche', 'select')
             and not has_function_privilege('anon', 'public.coaching_vergleich_setzen(uuid, uuid)', 'execute')
             and not has_function_privilege('anon', 'public.coaching_vergleiche_meine()', 'execute')
             and not has_function_privilege('anon', 'public.coaching_vergleich_ziele()', 'execute')
            then 'ja' else 'NEIN' end;
