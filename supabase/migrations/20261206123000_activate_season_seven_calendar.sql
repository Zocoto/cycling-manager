begin;
set local lock_timeout = '1s';
set local statement_timeout = '20s';
set local application_name = 'activate-season-seven-calendar';

-- Publish the new calendar for the planned edition only. Season activation
-- and all opening settlements still belong to the normal rollover.
do $activation$
declare
  v_source public.seasons%rowtype;
  v_target public.seasons%rowtype;
  v_next public.seasons%rowtype;
  v_edition_count integer;
  v_stage_count integer;
begin
  select * into strict v_source from public.seasons where game_year = 6 and status = 'active';
  select * into strict v_target from public.seasons where game_year = 7 and status = 'planned';
  if v_target.starts_on <> v_source.ends_on + 1
    or (clock_timestamp() at time zone 'Europe/Paris')::date >= v_target.starts_on
    or exists (
      select 1 from public.race_editions e join public.race_registrations r on r.race_edition_id = e.id
      where e.season_id = v_target.id and r.status in ('accepted','pending')
    )
    or exists (
      select 1 from public.team_seasons ts join public.team_finance_transactions f on f.team_season_id = ts.id
      where ts.season_id = v_target.id and f.status in ('pending','posted')
        and f.source_reference ~ '^(sponsor|rider-salary|staff-contract|youth-tuition):'
    ) then raise exception 'S7 has new commitments. Review before changing dates or installments.'; end if;

  select count(*) into v_edition_count from public.race_editions where season_id = v_target.id;
  select count(*) into v_stage_count from public.race_editions e
    join public.stages st on st.race_edition_id = e.id where e.season_id = v_target.id;
  if v_edition_count = 0 or v_stage_count = 0 then raise exception 'Missing S7 race template.'; end if;

  perform private.align_35_day_planned_seasons();
  perform private.prepare_long_season_race_calendar(v_target.id);

  select * into strict v_target from public.seasons where id = v_target.id;
  select * into strict v_next from public.seasons where game_year = 8 and status = 'planned';
  if v_target.ends_on <> v_target.starts_on + 34 or v_next.starts_on <> v_target.ends_on + 1
    or not private.game_season_calendar_complete(v_target.id)
    or (select count(*) from public.race_editions where season_id = v_target.id) <> v_edition_count
    or (select count(*) from public.race_editions e join public.stages st on st.race_edition_id = e.id
      where e.season_id = v_target.id) <> v_stage_count then
    raise exception 'S7 calendar integrity check failed.';
  end if;

  if exists (
    select 1 from public.race_editions e join public.races r on r.id = e.race_id
    join public.stages st on st.race_edition_id = e.id and st.status <> 'cancelled'
    join public.season_days d on d.id = st.season_day_id
    where e.season_id = v_target.id and e.status <> 'cancelled' and (
      d.day_number in (1,18,35)
      or (r.competition_type = 'standard' and d.day_number in (8,20,24,34))
      or (r.competition_type in ('national_road','national_time_trial') and d.day_number <> 8)
      or (r.competition_type = 'continental_championship' and d.day_number <> 20)
      or (r.competition_type = 'nations_cup' and d.day_number <> 24)
      or (r.competition_type = 'world_championship' and d.day_number <> 34)
    )
  ) then raise exception 'A protected S7 day or championship date is inconsistent.'; end if;

  if not exists (
    select 1 from public.race_editions e join public.races r on r.id = e.race_id
    join public.stages st on st.race_edition_id = e.id and st.stage_number = 1
    join public.season_days d on d.id = st.season_day_id
    where e.season_id = v_target.id and r.slug = 'corsa-delle-regioni' and d.day_number = 2
      and (e.registration_closes_at at time zone 'Europe/Paris') = d.calendar_date::timestamp + time '08:00'
  ) then raise exception 'The Giro must open the Élite season with its usual J2 morning deadline.'; end if;
end;
$activation$;

set constraints all immediate;
notify pgrst, 'reload schema';
commit;
