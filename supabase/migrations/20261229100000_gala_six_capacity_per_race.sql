begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- A team chooses one division, but only a non-empty lineup uses a PCM slot.
-- The existing save RPC replaces all lineups in one transaction, in event order.
-- Check each changed race once per statement, including edits to an existing entry.
create or replace function private.guard_season_six_gala_course_capacity()
returns trigger language plpgsql volatile security definer set search_path = ''
set lock_timeout = '1s' set statement_timeout = '5s' as $$
declare
  v_course record;
  v_now timestamptz;
begin
  for v_course in
    select ev.edition_id,ev.event_key
    from (select distinct edition_id,event_key from new_lineups) changed
    join public.season_gala_events ev using (edition_id,event_key)
    join public.season_gala_editions edition on edition.id=ev.edition_id and edition.target_game_year=7
    join public.seasons s on s.id=edition.source_season_id and s.game_year=6
    order by ev.program,ev.position
  loop
    if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then
      raise exception using errcode='40001',
        message='Réessayez cette inscription dans une nouvelle transaction READ COMMITTED.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(
      'season-gala-s6-capacity:'||v_course.edition_id::text||':'||v_course.event_key,0));

    -- Use fresh snapshots after waiting for any concurrent last-place save.
    v_now:=clock_timestamp();
    if not exists (
      select 1 from public.season_gala_editions edition
      join public.seasons s on s.id=edition.source_season_id
      where edition.id=v_course.edition_id and edition.status='open'
        and s.status in ('active','completed')
        and v_now>=edition.registration_opens_at and v_now<edition.registration_closes_at
    ) then
      raise exception 'Les inscriptions du gala sont closes.';
    end if;

    -- AFTER statement: the submitting team's new lineup is already included.
    if (select count(distinct r.entry_id) from public.season_gala_entry_riders r
        where r.edition_id=v_course.edition_id and r.event_key=v_course.event_key) > 22 then
      raise exception 'Cette course du gala est complète (22 équipes maximum).';
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function private.guard_season_six_gala_course_capacity() from public,anon,authenticated,service_role;

drop trigger if exists season_six_gala_program_capacity on public.season_gala_entries;
drop function if exists private.guard_season_six_gala_program_capacity();
create or replace trigger season_six_gala_course_capacity_insert
after insert on public.season_gala_entry_riders referencing new table as new_lineups
for each statement execute function private.guard_season_six_gala_course_capacity();
create or replace trigger season_six_gala_course_capacity_update
after update on public.season_gala_entry_riders referencing new table as new_lineups
for each statement execute function private.guard_season_six_gala_course_capacity();
commit;
