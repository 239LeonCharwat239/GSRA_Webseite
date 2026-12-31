-- =========================================================
-- GSRA – 086: Weitere Personen in einen Gruppenanruf oder Sprachraum holen (Wunsch 30.12.)
-- =========================================================
--  * Wer in einem Gruppenanruf oder Sprachraum mitspricht, kann bei einem anderen Mitglied klingeln lassen – auch in
--    großen Gruppen, in denen ein Anruf sonst nicht bei allen klingelt.
--  * Es klingelt nur bei Leuten, die dort hinein dürfen. Stumme Chats, Blockierte und gerade Entfernte klingeln nie.
--  * Grenzen gegen Nerven: bei derselben Person einmal je Minute und dreimal in 10 Minuten, insgesamt 15-mal in 10 Minuten.
--  * Kostet nichts Regelmäßiges: eine Zeile und eine Meldung je Klick. Die Zeilen verschwinden nach einem Tag.
-- Voraussetzung: 081. Darf mehrfach laufen. Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

create table if not exists public.anruf_rufe (
  anruf_id uuid not null references public.anrufe(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,   -- bei wem es klingelt
  von      uuid not null references auth.users(id) on delete cascade,   -- wer holt
  am       timestamptz not null default now()
);
create index if not exists anruf_rufe_von_idx on public.anruf_rufe (von, am desc);
create index if not exists anruf_rufe_user_idx on public.anruf_rufe (user_id, am desc);
create index if not exists anruf_rufe_anruf_idx on public.anruf_rufe (anruf_id);
alter table public.anruf_rufe enable row level security;
revoke all on public.anruf_rufe from public, anon, authenticated;

create or replace function public.anruf_holen(_anruf uuid, _user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _me  uuid := auth.uid();
  _a   public.anrufe%rowtype;
  _c   public.chats%rowtype;
  _max integer := greatest(2, least(25, public.gsra_wert('anruf_personen', 8)::integer));
begin
  if _me is null then raise exception 'Bitte melde dich an.'; end if;
  if public.is_banned() then raise exception 'Dein Konto ist gesperrt.'; end if;
  if _user is null or _user = _me then raise exception 'Bitte wähle eine andere Person aus.'; end if;
  select * into _a from public.anrufe where id = _anruf and ended_at is null;
  if _a.id is null or not exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _anruf and t.user_id = _me and t.dabei and t.zuletzt > now() - interval '90 seconds') then
    raise exception 'Du bist gerade nicht in diesem Anruf.';
  end if;
  select * into _c from public.chats where id = _a.chat_id;
  if _c.title is null or _c.user1_id is distinct from _c.user2_id then raise exception 'Weitere Personen gehen nur in Gruppen.'; end if;
  if public.anruf_zugang(_a.chat_id, _a.channel_id, _me) <> 'sprechen' then raise exception 'Du hörst hier nur zu.'; end if;
  if public.anruf_zugang(_a.chat_id, _a.channel_id, _user) = 'nein' then raise exception 'Diese Person darf hier nicht hinein.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gsra-holen:' || _me::text, 0)); -- zwei Klicks gleichzeitig zählen auch
  if exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _anruf and t.user_id = _user and t.dabei and t.zuletzt > now() - interval '90 seconds') then
    raise exception 'Diese Person ist schon dabei.';
  end if;
  -- Ein Satz für alle drei Fälle: Wer blockiert, stumm geschaltet oder entfernt wurde, soll man daran nicht ablesen
  if exists (select 1 from public.anruf_teilnehmer t where t.anruf_id = _anruf and t.user_id = _user and t.raus_bis > now())
     or exists (select 1 from public.chat_mutes s where s.chat_id = _a.chat_id and s.user_id = _user and s.bis > now())
     or exists (select 1 from public.user_blocks b where (b.blocker_id = _user and b.blocked_id = _me) or (b.blocker_id = _me and b.blocked_id = _user)) then
    raise exception 'Diese Person ist gerade nicht erreichbar.';
  end if;
  if (select count(*) from public.anruf_teilnehmer t where t.anruf_id = _anruf and t.dabei) >= _max then raise exception 'Hier ist gerade alles voll (höchstens % Personen).', _max; end if;
  if exists (select 1 from public.anruf_rufe r where r.user_id = _user and r.anruf_id = _anruf and r.am > now() - interval '1 minute') then
    raise exception 'Dort klingelt es gerade schon. Bitte warte eine Minute.';
  end if;
  if (select count(*) from public.anruf_rufe r where r.von = _me and r.user_id = _user and r.am > now() - interval '10 minutes') >= 3
     or (select count(*) from public.anruf_rufe r where r.von = _me and r.am > now() - interval '10 minutes') >= 15 then
    raise exception 'Das war gerade ziemlich oft. Bitte warte ein paar Minuten.';
  end if;

  delete from public.anruf_rufe where am < now() - interval '1 day';
  insert into public.anruf_rufe (anruf_id, user_id, von) values (_anruf, _user, _me);
  perform public.anruf_senden(_user, jsonb_build_object('art', 'klingelt', 'anruf', _anruf, 'chat', _a.chat_id, 'video', _a.video, 'von', _me,
    'name', (select coalesce(p.username, 'Fahrer') from public.profiles p where p.id = _me), 'avatar', (select p.avatar_url from public.profiles p where p.id = _me),
    'gruppe', _c.title, 'kanal', _a.channel_id, 'raum', (select k.name from public.group_channels k where k.id = _a.channel_id)));
end;
$$;

-- Endet der Anruf, hört es auch bei den dazugeholten Leuten auf zu klingeln
create or replace function public.anruf_rufe_still()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare _wer uuid;
begin
  for _wer in select distinct r.user_id from public.anruf_rufe r where r.anruf_id = new.id and r.am > now() - interval '1 minute' loop
    perform public.anruf_senden(_wer, jsonb_build_object('art', 'still', 'anruf', new.id));
  end loop;
  return null;
end;
$$;
drop trigger if exists gsra_anruf_rufe_still on public.anrufe;
create trigger gsra_anruf_rufe_still after update of ended_at on public.anrufe
  for each row when (old.ended_at is null and new.ended_at is not null) execute function public.anruf_rufe_still();

revoke execute on function public.anruf_holen(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.anruf_rufe_still() from public, anon, authenticated;
grant execute on function public.anruf_holen(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'Weitere in den Anruf holen 086' as pruefung,
       case when to_regprocedure('public.anruf_holen(uuid, uuid)') is not null
             and exists (select 1 from pg_trigger where tgname = 'gsra_anruf_rufe_still')
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Tabelle nur über die Funktion erreichbar, Gäste ausgeschlossen',
       case when (select c.relrowsecurity from pg_class c where c.oid = 'public.anruf_rufe'::regclass)
             and not has_table_privilege('authenticated', 'public.anruf_rufe', 'select')
             and not has_table_privilege('authenticated', 'public.anruf_rufe', 'insert')
             and not has_function_privilege('anon', 'public.anruf_holen(uuid, uuid)', 'execute')
            then 'ja' else 'NEIN' end;
