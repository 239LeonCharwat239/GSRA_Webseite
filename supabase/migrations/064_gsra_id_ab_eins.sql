-- =========================================================
-- GSRA – 064: GSRA-ID ab 1 (Wunsch 02.12.: „nicht 100001, sondern 000001“)
-- =========================================================
-- Die GSRA-ID war eine fortlaufende Zahl ab 100001. Ab jetzt zählt sie ab 1; angezeigt wird sie überall sechsstellig
-- mit Nullen (#000001, #000002 …), eingeben darf man sie mit oder ohne Nullen.
--  * Bestehende Konten behalten ihre Reihenfolge: 100001 → 1, 100002 → 2, 100003 → 3 (nichts wird durchgemischt).
--  * Neue Konten bekommen die nächste freie Zahl (höchste vorhandene + 1).
--  * Ändern kann die ID weiterhin niemand selbst (Schutz aus 003/021 bleibt).
-- Darf mehrfach laufen: Umnummeriert wird genau einmal – danach beginnt der Zähler bei 1, und ein zweiter Lauf
-- erkennt das. Würde dabei eine Nummer doppelt vergeben, bricht das Skript ab und ändert nichts.
-- Am Ende: Kontrollabfrage („bereit“ …).
-- =========================================================

do $$
begin
  if (select start_value from pg_sequences where schemaname = 'public' and sequencename = 'profiles_gsra_id_seq') <> 1 then
    if exists (select 1 from public.profiles a join public.profiles b on b.gsra_id = a.gsra_id - 100000 where a.gsra_id >= 100001) then
      raise exception 'GSRA-ID: Umnummerieren nicht möglich – eine Zielnummer ist schon vergeben. Nichts geändert.';
    end if;
    update public.profiles set gsra_id = gsra_id - 100000 where gsra_id >= 100001;
    alter sequence public.profiles_gsra_id_seq minvalue 1 start with 1;
  end if;
end $$;

-- Zähler hinter der höchsten vorhandenen ID (nächstes Konto = höchste + 1; ohne Konten: 1)
select setval('public.profiles_gsra_id_seq',
              greatest(coalesce((select max(gsra_id) from public.profiles), 1), 1),
              exists (select 1 from public.profiles));

-- ---------------------------------------------------------
-- Kontrolle
-- ---------------------------------------------------------
select 'GSRA-ID ab 1' as pruefung,
       case when (select start_value from pg_sequences where schemaname = 'public' and sequencename = 'profiles_gsra_id_seq') = 1
             and (select last_value from public.profiles_gsra_id_seq) >= coalesce((select max(gsra_id) from public.profiles), 1)
            then 'bereit' else 'FEHLT' end as ergebnis
union all
select 'Keine doppelten IDs',
       case when (select count(*) from public.profiles) = (select count(distinct gsra_id) from public.profiles) then 'ja' else 'NEIN' end;
