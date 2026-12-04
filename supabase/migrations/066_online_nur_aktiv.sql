-- =========================================================
-- GSRA 066 – „online“ nur, wer wirklich da ist (Fund vom 04.12.2026)
-- =========================================================
-- Ein Geschäftspartner stand 3–4 Tage durchgehend auf „online“. Seit dem 02.12. melden Webseite und App ein
-- Lebenszeichen nur noch bei echter Nutzung (Maus/Tastatur in den letzten 5 Minuten oder eine laufende Simulation).
-- Ältere Fassungen – ein GSRA-Tab, der seit vor dem 02.12. offen ist, oder eine ältere App – melden aber weiter jede
-- Minute, egal ob jemand da ist. Die Datenbank kann das nicht unterscheiden, solange alle dieselbe Funktion rufen.
-- Darum ab jetzt:
--   * presence_ping(): das neue Lebenszeichen – nur noch von Seiten/Apps, die vorher prüfen, ob jemand da ist
--   * touch_presence(): bleibt (gleiche Form) für Abmelden und „spielt gerade …“; ein reines Lebenszeichen darüber
--     (so rufen es nur die alten Fassungen) zählt nicht mehr → wer nur noch einen alten Tab offen hat, ist nach
--     höchstens 3 Minuten offline
-- Sichtbarkeit unverändert (last_seen_of aus 049). Darf mehrfach laufen. Setzt 004 und 049 voraus.
-- =========================================================

create or replace function public.presence_ping(_game text default null, _set_game boolean default false)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.user_presence (user_id, last_seen_at, current_game, updated_at, offline_at)
  values (auth.uid(), now(), case when _set_game then nullif(left(trim(_game), 40), '') end, now(), null)
  on conflict (user_id) do update set
    current_game = case
      when _set_game then nullif(left(trim(_game), 40), '')
      when public.user_presence.last_seen_at < now() - interval '5 minutes' or public.user_presence.offline_at is not null then null
      else public.user_presence.current_game
    end,
    last_seen_at = now(),
    offline_at = null,
    updated_at = now();
end;
$$;

create or replace function public.touch_presence(_game text default null, _set_game boolean default false,
                                                 _offline boolean default false)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then return; end if;
  if _offline then
    update public.user_presence
    set last_seen_at = now(), offline_at = now(), current_game = null, updated_at = now()
    where user_id = auth.uid();
    return;
  end if;
  -- Spiel setzen/entfernen ist eine echte Handlung (bzw. eine laufende Simulation) → zählt als Lebenszeichen.
  -- Ein reines Lebenszeichen über diese Funktion kommt nur noch von alten Fassungen, die auch ohne Nutzung
  -- jede Minute melden (Fund 04.12.) – es zählt nicht mehr. Neue Fassungen nutzen presence_ping.
  if not coalesce(_set_game, false) then return; end if;
  perform public.presence_ping(_game, true);
end;
$$;

revoke execute on function public.presence_ping(text, boolean) from public, anon;
grant execute on function public.presence_ping(text, boolean) to authenticated;
revoke execute on function public.touch_presence(text, boolean, boolean) from public, anon;
grant execute on function public.touch_presence(text, boolean, boolean) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle (erwartet: „bereit“, „ja“)
-- ---------------------------------------------------------
select 'Online nur bei Nutzung 066' as pruefung,
       case when to_regprocedure('public.presence_ping(text, boolean)') is not null
             and position('presence_ping' in pg_get_functiondef('public.touch_presence(text, boolean, boolean)'::regprocedure)) > 0
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Gäste ausgeschlossen',
       case when not has_function_privilege('anon', 'public.presence_ping(text, boolean)', 'execute')
             and not has_function_privilege('anon', 'public.touch_presence(text, boolean, boolean)', 'execute') then 'ja' else 'NEIN' end;
