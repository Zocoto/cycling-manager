begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- The manager arbitrates confirmed arrivals after rollover. Keep the existing
-- capacity check for ordinary signings, including instant academy promotions.
do $capacity$
declare
  v_signature constant regprocedure := 'public.enforce_team_roster_capacity()'::regprocedure;
  v_definition text;
  v_anchor constant text := $anchor$  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('team-roster:' || new.team_id::text, 0)
  );$anchor$;
  v_guard constant text := $guard$
  if tg_op = 'INSERT' and new.status = 'active' and new.acquisition_type = 'academy'
    and new.start_season_id = new.end_season_id
    and new.start_season_id::text = pg_catalog.current_setting('cycling_manager.rollover_target_season', true)
    and new.rider_id::text = pg_catalog.current_setting('cycling_manager.rollover_promotion_rider', true)
    and exists (
      select 1
      from public.seasons as target
      join public.youth_academy_riders as academy
        on academy.id = nullif(pg_catalog.current_setting('cycling_manager.rollover_promotion_academy', true), '')::uuid
       and academy.team_id = new.team_id and academy.status = 'recruited'
       and academy.promotion_game_year <= target.game_year
       and (academy.promoted_rider_id is null or academy.promoted_rider_id = new.rider_id)
      where target.id = new.start_season_id and target.game_year >= 6
        and target.status = 'active' and target.current_day_number = 1
    )
  then
    return new;
  end if;
$guard$;
begin
  select replace(pg_catalog.pg_get_functiondef(v_signature), chr(13), '') into v_definition;
  if position(v_guard in v_definition) > 0 then return; end if;
  if cardinality(string_to_array(v_definition, v_anchor)) <> 2
    or position('old.status = ''planned'' and new.status = ''active''' in v_definition) = 0
  then
    raise exception 'Unexpected rider contract capacity guard; junior promotion migration cancelled.';
  end if;
  execute replace(v_definition, v_anchor, v_anchor || E'\n' || v_guard);
end;
$capacity$;

do $rollover$
declare
  v_signature constant regprocedure := 'public.rollover_game_season(uuid,boolean)'::regprocedure;
  v_definition text;
  v_start constant text := E'  for v_youth in\n    with firm_contracts as materialized (';
  v_end constant text := E'  loop\n    if v_youth.status = ''release_pending''';
  v_capacity_check constant text := 'public.get_team_roster_limit(candidate.team_id) - coalesce(firm.rider_count, 0)';
  v_query constant text := $query$  for v_youth in
    select academy.*, (academy.status = 'recruited') as promote_to_pro
    from public.youth_academy_riders as academy
    where (academy.status = 'recruited' and academy.promotion_game_year <= v_target.game_year)
      or (academy.status = 'active' and v_target.game_year - academy.birth_game_year > 18)
      or academy.status = 'release_pending'
    order by academy.team_id, (academy.status <> 'recruited'), academy.id
$query$;
  v_insert constant text := $insert$    if v_youth.promote_to_pro then
      insert into public.rider_contracts ($insert$;
  v_open_context constant text := $open$    if v_youth.promote_to_pro then
      perform pg_catalog.set_config('cycling_manager.rollover_promotion_academy', v_youth.id::text, true);
      perform pg_catalog.set_config('cycling_manager.rollover_promotion_rider', v_new_rider_id::text, true);
      insert into public.rider_contracts ($open$;
  v_insert_end constant text := $end$        and team_season.season_id = v_target.id;

      update public.youth_academy_riders
      set status = 'promoted'$end$;
  v_close_context constant text := $close$        and team_season.season_id = v_target.id;
      perform pg_catalog.set_config('cycling_manager.rollover_promotion_academy', '', true);
      perform pg_catalog.set_config('cycling_manager.rollover_promotion_rider', '', true);

      update public.youth_academy_riders
      set status = 'promoted'$close$;
  v_notification_start constant text := E'      if v_youth.status = ''recruited'' then\n        insert into public.youth_development_notifications (';
  v_notification_end constant text := '      v_released_youth := v_released_youth + 1;';
  v_start_position integer;
  v_end_position integer;
begin
  select replace(pg_catalog.pg_get_functiondef(v_signature), chr(13), '') into v_definition;
  if position(v_query in v_definition)>0 and position(v_open_context in v_definition)>0
    and position(v_close_context in v_definition)>0 and position('youth-roster-overflow:' in v_definition)=0
  then return; end if;

  if cardinality(string_to_array(v_definition, v_start))<>2
    or cardinality(string_to_array(v_definition, v_end))<>2
    or cardinality(string_to_array(v_definition, v_insert))<>2
    or cardinality(string_to_array(v_definition, v_insert_end))<>2
    or cardinality(string_to_array(v_definition, v_notification_start))<>2
    or cardinality(string_to_array(v_definition, v_notification_end))<>2
    or position('set_config(''cycling_manager.rollover_target_season'', v_target.id::text, true)' in v_definition)=0
  then
    raise exception 'Unexpected rollover junior promotion blocks; migration cancelled.';
  end if;

  v_start_position := position(v_start in v_definition);
  v_end_position := position(v_end in v_definition);
  if v_end_position<=v_start_position
    or position(v_capacity_check in substring(v_definition from v_start_position for v_end_position-v_start_position))=0
  then raise exception 'Expected junior capacity ranking was not found.'; end if;
  v_definition := overlay(v_definition placing v_query from v_start_position for v_end_position-v_start_position);
  v_definition := replace(v_definition, v_insert, v_open_context);
  v_definition := replace(v_definition, v_insert_end, v_close_context);

  v_start_position := position(v_notification_start in v_definition);
  v_end_position := position(v_notification_end in v_definition);
  if v_end_position<=v_start_position
    or position('youth-roster-overflow:' in substring(v_definition from v_start_position for v_end_position-v_start_position))=0
  then raise exception 'Expected automatic junior release notice was not found.'; end if;
  v_definition := overlay(v_definition placing '' from v_start_position for v_end_position-v_start_position);

  execute v_definition;
end;
$rollover$;

comment on function public.rollover_game_season(uuid, boolean) is
  'Bascule atomique. Les juniors dont la promotion est programmée rejoignent leur club à J1. Le DS arbitre ensuite un éventuel dépassement.';

commit;
