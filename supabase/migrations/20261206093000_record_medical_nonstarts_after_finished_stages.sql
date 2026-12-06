begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- These two riders finished stage 1 injured, then missed stage 2 while still
-- medically unavailable. Record that actual non-start instead of treating the
-- finished stage as an abandonment. Official results and scenarios stay intact.
do $medical_nonstarts$
declare
  v_season_id constant uuid := 'a626036c-b5c7-4d5e-be10-9d4b748e6c25';
  v_edition_id constant uuid := 'cba5513f-c5b8-4aa3-bad8-a9668aad1795';
  v_source_stage_id constant uuid := '2338a94a-70f7-4214-b3db-8ccde8be9303';
  v_nonstart_stage_id constant uuid := 'fd8b49b1-f048-46a3-a838-86f75de6902e';
  v_departure_at constant timestamptz := '2026-12-05T17:00:00Z';
  v_source_stage public.stages%rowtype;
  v_nonstart_stage public.stages%rowtype;
  v_simulation public.official_stage_simulations%rowtype;
  v_old public.stage_rider_unavailabilities%rowtype;
  v_recorded public.stage_rider_unavailabilities%rowtype;
  v_injury public.rider_injuries%rowtype;
  v_case record;
  v_old_exists boolean;
  v_recorded_exists boolean;
  v_changed integer;
begin
  perform 1
  from public.race_editions as edition
  join public.seasons as season on season.id = edition.season_id
  where edition.id = v_edition_id
    and edition.season_id = v_season_id
    and season.game_year = 6;
  if not found then
    raise exception 'Medical non-start repair: audited edition changed.';
  end if;

  select * into v_source_stage
  from public.stages where id = v_source_stage_id for share;
  if not found or v_source_stage.race_edition_id is distinct from v_edition_id
    or v_source_stage.stage_number is distinct from 1
    or v_source_stage.status is distinct from 'completed' then
    raise exception 'Medical non-start repair: audited source stage changed.';
  end if;

  select * into v_nonstart_stage
  from public.stages where id = v_nonstart_stage_id for share;
  if not found or v_nonstart_stage.race_edition_id is distinct from v_edition_id
    or v_nonstart_stage.stage_number is distinct from 2
    or v_nonstart_stage.departure_at is distinct from v_departure_at
    or v_nonstart_stage.status is distinct from 'completed' then
    raise exception 'Medical non-start repair: audited non-start stage changed.';
  end if;

  select * into v_simulation
  from public.official_stage_simulations where stage_id = v_nonstart_stage_id for share;
  if not found or v_simulation.race_edition_id is distinct from v_edition_id
    or jsonb_typeof(v_simulation.input_data -> 'unavailableRiderIds') is distinct from 'array'
    or jsonb_typeof(v_simulation.input_data -> 'riders') is distinct from 'array'
    or jsonb_typeof(v_simulation.simulation_data -> 'results') is distinct from 'array' then
    raise exception 'Medical non-start repair: locked stage evidence is unavailable.';
  end if;

  for v_case in
    select * from (values
      ('0978861d-fda7-4e6b-a042-d3d39f6d7caa'::uuid,
       '0a1682dc-f5a0-45d7-b5a9-2361da4d4b89'::uuid,
       '92026b7e-f6b3-4f9e-841c-5d9b8732dae7'::uuid,
       '276eef49-6386-4db8-a7e3-12bc0b86d3f9'::uuid),
      ('c9a44ff6-4e4d-4cd2-a54e-249a1af501ea'::uuid,
       'fe311864-e194-44a8-aa91-061c98751de4'::uuid,
       'd280d6a1-e2c9-4db8-bd1f-50608eb5254c'::uuid,
       '694291c9-96e8-4ab8-87f7-f548957da11d'::uuid)
    ) as audited(rider_id, injury_id, roster_id, source_result_id)
    order by rider_id
  loop
    select * into v_old
    from public.stage_rider_unavailabilities
    where stage_id = v_source_stage_id and rider_id = v_case.rider_id
    for update;
    v_old_exists := found;

    select * into v_recorded
    from public.stage_rider_unavailabilities
    where stage_id = v_nonstart_stage_id and rider_id = v_case.rider_id
    for update;
    v_recorded_exists := found;

    if v_recorded_exists and (
      v_recorded.race_edition_id is distinct from v_edition_id
      or v_recorded.reason is distinct from 'injury'
      or v_recorded.result_status is distinct from 'did_not_start'
      or v_recorded.injury_id is distinct from v_case.injury_id
    ) then
      raise exception 'Medical non-start repair: an existing sporting exit must not be overwritten.';
    end if;

    -- A replay is a strict no-op after both audited facts have been corrected.
    if not v_old_exists and v_recorded_exists then
      continue;
    end if;
    if not v_old_exists
      or v_old.race_edition_id is distinct from v_edition_id
      or v_old.reason is distinct from 'injury'
      or v_old.result_status is distinct from 'finished'
      or v_old.injury_id is distinct from v_case.injury_id then
      raise exception 'Medical non-start repair: audited finisher ledger changed.';
    end if;

    perform 1
    from public.stage_results as result
    join public.race_rosters as roster on roster.id = result.race_roster_id
    join public.race_registrations as registration on registration.id = roster.race_registration_id
    where result.id = v_case.source_result_id
      and result.stage_id = v_source_stage_id
      and result.race_roster_id = v_case.roster_id
      and result.status = 'finished'
      and result.injury_id = v_case.injury_id
      and roster.rider_id = v_case.rider_id
      and registration.race_edition_id = v_edition_id
    for share of result, roster, registration;
    if not found then
      raise exception 'Medical non-start repair: official finish or ownership changed.';
    end if;

    select * into v_injury
    from public.rider_injuries where id = v_case.injury_id for share;
    if not found or v_injury.rider_id is distinct from v_case.rider_id
      or v_injury.source_stage_id is distinct from v_source_stage_id
      or not (v_injury.started_at <= v_departure_at
        and v_injury.expected_recovery_at > v_departure_at
        and coalesce(v_injury.recovered_at, 'infinity'::timestamptz) > v_departure_at) then
      raise exception 'Medical non-start repair: rider was not injured at the audited departure.';
    end if;

    if not ((v_simulation.input_data -> 'unavailableRiderIds') ? v_case.rider_id::text)
      or not ((v_simulation.input_data -> 'riders') @> jsonb_build_array(jsonb_build_object('id', v_case.rider_id::text)))
      or exists (
        select 1 from jsonb_array_elements(v_simulation.simulation_data -> 'results') as result
        where result ->> 'riderId' = v_case.rider_id::text
      ) or exists (
        select 1 from public.stage_results as result
        join public.race_rosters as roster on roster.id = result.race_roster_id
        where result.stage_id = v_nonstart_stage_id and roster.rider_id = v_case.rider_id
      ) then
      raise exception 'Medical non-start repair: official non-start evidence changed.';
    end if;

    insert into public.stage_rider_unavailabilities (
      stage_id, race_edition_id, rider_id, reason, result_status, injury_id
    ) values (
      v_nonstart_stage_id, v_edition_id, v_case.rider_id, 'injury', 'did_not_start', v_case.injury_id
    ) on conflict (stage_id, rider_id) do nothing;

    perform 1 from public.stage_rider_unavailabilities
    where stage_id = v_nonstart_stage_id and rider_id = v_case.rider_id
      and race_edition_id = v_edition_id and reason = 'injury'
      and result_status = 'did_not_start' and injury_id = v_case.injury_id;
    if not found then
      raise exception 'Medical non-start repair: non-start was not recorded.';
    end if;

    delete from public.stage_rider_unavailabilities
    where stage_id = v_source_stage_id and rider_id = v_case.rider_id
      and race_edition_id = v_edition_id and reason = 'injury'
      and result_status = 'finished' and injury_id = v_case.injury_id;
    get diagnostics v_changed = row_count;
    if v_changed <> 1 then
      raise exception 'Medical non-start repair: finisher ledger removal changed unexpectedly.';
    end if;
  end loop;
end;
$medical_nonstarts$;

commit;
