-- =========================================================
-- GSRA 094 – Admins der Seite haben alle Vorteile (Wunsch 02.01.2027)
--  * Jedes Konto mit der Rolle „admin“ hat automatisch die beste Stufe (zurzeit Pole), ist Coach und Painter.
--  * Das hängt allein an der Rolle: Wer sie verliert, verliert sofort auch die Vorteile. Moderatoren und normale
--    Mitglieder bekommen nichts davon. Die Rolle selbst vergibt weiterhin nur der SQL Editor (021).
--  * Kein Abo, keine Zahlung: In user_plans und payments steht nichts, die Kosten-Übersicht zählt Admins nicht als Kunden.
--  * Eine Konto-Sperre und eine entzogene Coach- oder Painter-Lizenz gelten auch für Admins (Schutz der Kunden).
--  * Kommt später eine bessere Stufe, reicht eine Änderung in beste_stufe().
-- Einmal im SQL Editor ausführen (darf mehrfach laufen). Setzt 012, 027, 036, 046 und 076 voraus.
-- =========================================================

-- ---------------------------------------------------------
-- 1) Die zwei Bausteine (nur intern)
-- ---------------------------------------------------------
create or replace function public.ist_admin_konto(_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = _user and p.role = 'admin');
$$;
create or replace function public.beste_stufe()
returns text
language sql
immutable
set search_path = public
as $$
  select 'pole'::text;
$$;
revoke execute on function public.ist_admin_konto(uuid) from public, anon, authenticated;
revoke execute on function public.beste_stufe() from public, anon, authenticated;

-- ---------------------------------------------------------
-- 2) Stufe (wie 011, dazu Admins)
-- ---------------------------------------------------------
create or replace function public.plan_of(_user uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
    when exists (select 1 from public.team_members tm join public.teams t on t.id = tm.team_id
                 where tm.user_id = _user and t.status in ('active', 'trialing', 'past_due')
                   and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')) then 'alliance'
    when exists (select 1 from public.user_plans p
                 where p.user_id = _user and p.status in ('active', 'trialing', 'past_due')
                   and (p.current_period_end is null or p.current_period_end > now() - interval '3 days')) then 'pole'
    when public.ist_admin_konto(_user) then public.beste_stufe()
    else 'paddock'
  end;
$$;

-- Eigene Mitgliedschaft (wie 012, dazu „admin“)
create or replace function public.my_membership()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _me   uuid := auth.uid();
  _team public.teams%rowtype;
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  select t.* into _team from public.teams t join public.team_members tm on tm.team_id = t.id where tm.user_id = _me;
  return jsonb_build_object(
    'plan', public.plan_of(_me),
    'admin', public.ist_admin_konto(_me), -- die Abo-Seite zeigt dann kein Abo, das es nicht gibt
    'pole', (select to_jsonb(p) - 'stripe_subscription_id' from public.user_plans p where p.user_id = _me),
    'team', case when _team.id is null then null else jsonb_build_object(
      'id', _team.id,
      'is_owner', _team.owner_id = _me,
      'owner_name', (select username from public.profiles where id = _team.owner_id),
      'status', _team.status,
      'current_period_end', _team.current_period_end,
      'cancel_at_period_end', _team.cancel_at_period_end,
      'invite_token', case when _team.owner_id = _me and _team.invite_created_at > now() - interval '14 days' then _team.invite_token end,
      'invite_expires_at', case when _team.owner_id = _me then _team.invite_created_at + interval '14 days' end,
      'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', tm.user_id, 'username', p.username,
                                                               'gsra_id', p.gsra_id, 'avatar_url', p.avatar_url,
                                                               'is_owner', tm.user_id = _team.owner_id)
                                            order by tm.user_id <> _team.owner_id, tm.added_at), '[]'::jsonb)
                  from public.team_members tm left join public.profiles p on p.id = tm.user_id
                  where tm.team_id = _team.id)) end,
    'has_customer', exists (select 1 from public.billing_customers c where c.user_id = _me));
end;
$$;

-- Namen in der Kopfzeile (wie 076, dazu Admins – wer seinen Namen ausblendet, bleibt ausgeblendet)
create or replace function public.visibility_names()
returns table (username text, plan text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  _namen jsonb;
  _stand timestamptz;
begin
  select h.namen, h.stand into _namen, _stand from public.header_namen h where h.eins;
  -- Nur einer rechnet, alle anderen bekommen solange den vorigen Stand
  if (_stand is null or _stand < now() - interval '10 minutes') and pg_try_advisory_xact_lock(hashtextextended('gsra-header-namen', 0)) then
    select coalesce(jsonb_agg(jsonb_build_object('username', x.name, 'plan', x.abo)), '[]'::jsonb) into _namen
      from (select p.username as name, min(a.abo) as abo -- „alliance“ steht im Alphabet vor „pole“
              from (select m.user_id, 'alliance' as abo from public.team_members m join public.teams t on t.id = m.team_id
                     where t.status in ('active', 'trialing', 'past_due') and (t.current_period_end is null or t.current_period_end > now() - interval '3 days')
                    union all
                    select u.user_id, 'pole' from public.user_plans u
                     where u.status in ('active', 'trialing', 'past_due') and (u.current_period_end is null or u.current_period_end > now() - interval '3 days')
                    union all
                    select x.id, public.beste_stufe() from public.profiles x where x.role = 'admin') a
              join public.profiles p on p.id = a.user_id
             where p.show_in_header and coalesce(trim(p.username), '') <> ''
               and not exists (select 1 from public.user_bans b
                                where b.user_id = p.id and b.lifted_at is null and (b.banned_until is null or b.banned_until > now()))
             group by p.id, p.username
             order by random()
             limit 300) x;
    insert into public.header_namen (eins, stand, namen) values (true, now(), _namen)
      on conflict (eins) do update set stand = excluded.stand, namen = excluded.namen;
  end if;
  return query select e.username, e.plan from jsonb_to_recordset(coalesce(_namen, '[]'::jsonb)) as e(username text, plan text) order by random();
end;
$$;

-- ---------------------------------------------------------
-- 3) Coach (wie 027 und 036, dazu Admins)
-- ---------------------------------------------------------
create or replace function public.coach_license_active(_user uuid)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select not exists (select 1 from public.user_bans b
                     where b.user_id = _user and b.lifted_at is null and (b.banned_until is null or b.banned_until > now()))
     and not exists (select 1 from public.coach_licenses l where l.user_id = _user and l.revoked_at is not null)
     and (exists (select 1 from public.coach_licenses l where l.user_id = _user and l.granted_at is not null)
          or exists (select 1 from public.pro_creators p where p.user_id = _user)
          or public.ist_admin_konto(_user));
$$;

create or replace function public.coach_license_status(_user uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _l public.coach_licenses;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if _user is distinct from auth.uid() and not public.is_moderator() then
    return jsonb_build_object('aktiv', public.coach_license_active(_user), 'pro', public.is_pro_creator(_user));
  end if;
  select * into _l from public.coach_licenses where user_id = _user;
  return jsonb_build_object(
    'aktiv', public.coach_license_active(_user),
    'pro', public.is_pro_creator(_user),
    'admin', public.ist_admin_konto(_user),
    'erteilt_am', _l.granted_at,
    'entzogen', case when _l.revoked_at is null then null
                     else jsonb_build_object('am', _l.revoked_at, 'grund', _l.revoked_reason, 'automatisch', _l.auto_revoked,
                                             'dauerhaft', coalesce(_l.permanent, false)) end,
    'regeln', public.coach_license_rules(),
    'fortschritt', public.coach_license_progress(_user));
end;
$$;

-- ---------------------------------------------------------
-- 4) Painter (wie 046, dazu Admins)
-- ---------------------------------------------------------
create or replace function public.painter_active(_user uuid)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select _user is not null
     and not exists (select 1 from public.user_bans b
                     where b.user_id = _user and b.lifted_at is null and (b.banned_until is null or b.banned_until > now()))
     and not exists (select 1 from public.painter_licenses l where l.user_id = _user and l.revoked_at is not null)
     and (exists (select 1 from public.painter_licenses l where l.user_id = _user and l.granted_at is not null)
          or exists (select 1 from public.pro_painters p where p.user_id = _user)
          or public.ist_admin_konto(_user));
$$;

create or replace function public.painter_status(_user uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _l public.painter_licenses;
begin
  if auth.uid() is null then raise exception 'Bitte melde dich an.'; end if;
  if _user is distinct from auth.uid() and not public.is_moderator() then
    return jsonb_build_object('aktiv', public.painter_active(_user), 'pro', public.is_pro_painter(_user));
  end if;
  select * into _l from public.painter_licenses where user_id = _user;
  return jsonb_build_object(
    'aktiv', public.painter_active(_user),
    'pro', public.is_pro_painter(_user),
    'coach', public.coach_license_active(_user),
    'admin', public.ist_admin_konto(_user),
    'erteilt_am', _l.granted_at,
    'entzogen', case when _l.revoked_at is null then null
                     else jsonb_build_object('am', _l.revoked_at, 'grund', _l.revoked_reason, 'automatisch', _l.auto_revoked) end,
    'regeln', public.coach_license_rules(),
    'fortschritt', public.coach_license_progress(_user));
end;
$$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Admins haben alle Vorteile 094' as pruefung,
       case when not has_function_privilege('anon', 'public.ist_admin_konto(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.ist_admin_konto(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.my_membership()', 'execute')
             and not has_function_privilege('anon', 'public.coach_license_status(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.painter_status(uuid)', 'execute')
             and not exists (select 1 from public.profiles p where p.role = 'admin' and public.plan_of(p.id) = 'paddock')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Admins / davon mit bester Stufe / Coach / Painter',
       count(*) || ' / ' || count(*) filter (where public.plan_of(p.id) <> 'paddock') || ' / ' || count(*) filter (where public.coach_license_active(p.id))
       || ' / ' || count(*) filter (where public.painter_active(p.id))
  from public.profiles p where p.role = 'admin';
