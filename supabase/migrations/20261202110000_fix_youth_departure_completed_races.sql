begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Some federation championships keep the DevTeam registration as registered
-- after publishing their final results. The edition/result lifecycle, not this
-- historical registration flag alone, determines whether a junior is racing.
do $migration$
declare
  v_definition text;
  v_old_guard constant text := $old_guard$
      and selected.academy_rider_id = v_academy.id
      and edition.start_day_number <= v_context.day_number
$old_guard$;
  v_new_guard constant text := $new_guard$
      and selected.academy_rider_id = v_academy.id
      and edition.season_id = v_context.season_id
      and edition.status = 'planned'
      and edition.start_day_number <= v_context.day_number
      and (
        (edition.race_format = 'stage_race'
          and edition.end_day_number > v_context.day_number)
        or not exists (
          select 1
          from public.development_race_results as result
          where result.race_edition_id = edition.id
            and result.academy_rider_id = v_academy.id
            and result.result_scope = 'general'
        )
      )
$new_guard$;
  v_old_delete constant text := $old_delete$
    delete from public.development_race_registration_riders as selected
    using public.development_race_registrations as registration
    where selected.registration_id = registration.id
      and registration.development_team_id = v_development_team_id
      and registration.status = 'registered'
      and selected.academy_rider_id = v_academy.id;
$old_delete$;
  v_new_delete constant text := $new_delete$
    delete from public.development_race_registration_riders as selected
    using public.development_race_registrations as registration,
      public.development_race_editions as edition
    where selected.registration_id = registration.id
      and registration.race_edition_id = edition.id
      and registration.development_team_id = v_development_team_id
      and registration.status = 'registered'
      and edition.season_id = v_context.season_id
      and edition.status = 'planned'
      and edition.start_day_number > v_context.day_number
      and selected.academy_rider_id = v_academy.id;
$new_delete$;
  v_old_invalid constant text := $old_invalid$
      where registration.development_team_id = v_development_team_id
        and registration.status = 'registered'
        and (
$old_invalid$;
  v_new_invalid constant text := $new_invalid$
      where registration.development_team_id = v_development_team_id
        and registration.status = 'registered'
        and edition.season_id = v_context.season_id
        and edition.status = 'planned'
        and edition.start_day_number > v_context.day_number
        and (
$new_invalid$;
begin
  select replace(pg_get_functiondef(
    'public.dismiss_current_team_youth_rider(uuid)'::regprocedure
  ), E'\r\n', E'\n') into v_definition;

  if strpos(v_definition, v_new_guard) > 0
    and strpos(v_definition, v_new_delete) > 0
    and strpos(v_definition, v_new_invalid) > 0 then
    return;
  end if;

  -- Replace only the three reviewed blocks, preserving finance, training,
  -- ownership, locking and next-season release behavior from the live function.
  if (length(v_definition)-length(replace(v_definition,v_old_guard,''))) / length(v_old_guard) <> 1
    or (length(v_definition)-length(replace(v_definition,v_old_delete,''))) / length(v_old_delete) <> 1
    or (length(v_definition)-length(replace(v_definition,v_old_invalid,''))) / length(v_old_invalid) <> 1 then
    raise exception 'Unexpected junior departure guards; migration cancelled.';
  end if;
  v_definition := replace(v_definition, v_old_guard, v_new_guard);
  v_definition := replace(v_definition, v_old_delete, v_new_delete);
  v_definition := replace(v_definition, v_old_invalid, v_new_invalid);
  execute v_definition;
end;
$migration$;

-- No historical selections, results, registrations or player choices are
-- rewritten. The existing bulk RPC automatically uses the corrected guard.
notify pgrst, 'reload schema';
commit;
