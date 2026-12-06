begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Keep the historical roster and every official result. A terminal result only
-- releases the stages which the rider cannot start afterwards in that edition.
-- The actual stage which they started remains a calendar commitment.
do $release_abandoned_tour_conflicts$
declare
  v_signature regprocedure;
  v_definition text;
  v_slot_comparison text;
  v_matches integer;
  v_marker constant text := '-- abandoned-tour-calendar-conflicts-v1';
  v_pattern constant text := '(other_stage[.]day_slot[[:space:]]*=[[:space:]]*target_stage[.]day_slot|target_stage[.]day_slot[[:space:]]*=[[:space:]]*other_stage[.]day_slot)';
  v_predicate constant text := $predicate$
      -- abandoned-tour-calendar-conflicts-v1
      and not exists (
        select 1
        from public.race_rosters as eliminated_roster
        join public.race_registrations as eliminated_registration
          on eliminated_registration.id = eliminated_roster.race_registration_id
         and eliminated_registration.race_edition_id = other_edition.id
        join public.stage_results as eliminated_result
          on eliminated_result.race_roster_id = eliminated_roster.id
        join public.stages as eliminated_stage
          on eliminated_stage.id = eliminated_result.stage_id
        where eliminated_roster.rider_id = other_roster.rider_id
          and eliminated_stage.race_edition_id = other_edition.id
          and eliminated_stage.stage_number < other_stage.stage_number
          and eliminated_result.status in (
            'did_not_start', 'did_not_finish', 'disqualified', 'outside_time_limit'
          )
      )
      and not exists (
        select 1
        from public.stage_rider_unavailabilities as eliminated_ledger
        join public.stages as eliminated_ledger_stage
          on eliminated_ledger_stage.id = eliminated_ledger.stage_id
        where eliminated_ledger.rider_id = other_roster.rider_id
          and eliminated_ledger.race_edition_id = other_edition.id
          and eliminated_ledger_stage.race_edition_id = other_edition.id
          and eliminated_ledger_stage.stage_number < other_stage.stage_number
          and eliminated_ledger.result_status in (
            'did_not_start', 'did_not_finish', 'disqualified', 'outside_time_limit'
          )
      )$predicate$;
begin
  foreach v_signature in array array[
    'public.get_current_team_race_roster_options_before_reconnaissance(uuid)'::regprocedure,
    'public.get_current_team_race_roster_options_before_current_form(uuid)'::regprocedure,
    'public.save_current_team_race_roster(uuid,uuid[])'::regprocedure,
    'public.complete_current_team_underfilled_race_roster(uuid,jsonb)'::regprocedure,
    'public.enforce_pending_race_roster_conflicts()'::regprocedure
  ]
  loop
    select replace(pg_get_functiondef(v_signature), E'\r\n', E'\n')
      into v_definition;
    select count(*)::integer, min(matches[1])
      into v_matches, v_slot_comparison
    from regexp_matches(v_definition, v_pattern, 'g') as matches;

    if v_matches <> 1
      or position('other_roster.rider_id' in v_definition) = 0
      or position('other_edition.id' in v_definition) = 0
    then
      raise exception 'Unexpected stage-slot conflict guard in %; migration stopped.', v_signature;
    end if;

    if position(v_marker in v_definition) > 0 then
      if position(v_predicate in v_definition) = 0
        or array_length(string_to_array(v_definition, v_marker), 1) <> 2
      then
        raise exception 'Incomplete abandoned-tour calendar guard in %; migration stopped.', v_signature;
      end if;
      continue;
    end if;

    execute replace(v_definition, v_slot_comparison, v_slot_comparison || v_predicate);
  end loop;
end;
$release_abandoned_tour_conflicts$;

-- Some real non-starters were recorded by the sporting unavailability ledger
-- without a stage_result. They must not reserve later projected race days.
-- A finished rider carrying a healed injury is deliberately not terminal.
do $release_abandoned_tour_projected_days$
declare
  v_definition text;
  v_marker constant text := '-- abandoned-tour-projected-days-v1';
  v_old constant text := '    group by rider.rider_id';
  v_predicate constant text := $predicate$      -- abandoned-tour-projected-days-v1
      and not exists (
        select 1
        from public.stage_rider_unavailabilities as eliminated_ledger
        join public.stages as eliminated_ledger_stage
          on eliminated_ledger_stage.id = eliminated_ledger.stage_id
        where eliminated_ledger.rider_id = rider.rider_id
          and eliminated_ledger.race_edition_id = edition.id
          and eliminated_ledger_stage.race_edition_id = edition.id
          and eliminated_ledger_stage.stage_number <= stage.stage_number
          and eliminated_ledger.result_status in (
            'did_not_start', 'did_not_finish', 'disqualified', 'outside_time_limit'
          )
      )
$predicate$;
begin
  select replace(pg_get_functiondef(
    'public.get_registration_season_race_days(uuid,uuid[])'::regprocedure
  ), E'\r\n', E'\n') into v_definition;

  if position(v_marker in v_definition) > 0 then
    if position(v_predicate in v_definition) = 0
      or array_length(string_to_array(v_definition, v_marker), 1) <> 2
    then
      raise exception 'Incomplete abandoned-tour projected-day guard; migration stopped.';
    end if;
    return;
  end if;

  if array_length(string_to_array(v_definition, v_old), 1) <> 2
    or position('result_stage.stage_number < stage.stage_number' in v_definition) = 0
    or position('rider.season_race_days + coalesce(remaining.stage_count, 0)' in v_definition) = 0
  then
    raise exception 'Unexpected projected race-day calculation; migration stopped.';
  end if;
  execute replace(v_definition, v_old, v_predicate || v_old);
end;
$release_abandoned_tour_projected_days$;

notify pgrst, 'reload schema';
commit;
