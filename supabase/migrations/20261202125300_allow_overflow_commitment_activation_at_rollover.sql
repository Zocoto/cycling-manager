begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- A planned contract is already counted in the club’s commitments. Starting
-- it at rollover must not prevent J1 from opening and the club from acting.
do $migration$
declare
  v_signature constant regprocedure := 'public.enforce_team_roster_capacity()'::regprocedure;
  v_definition text;
  v_anchor constant text := $anchor$  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('team-roster:' || new.team_id::text, 0)
  );$anchor$;
  v_guard constant text := $guard$
  if tg_op = 'UPDATE' then
    if old.status = 'planned' and new.status = 'active'
      and pg_catalog.pg_trigger_depth() > 1
      and new.start_season_id::text = pg_catalog.current_setting('cycling_manager.rollover_target_season', true)
      and (new.id, new.team_id, new.rider_id, new.start_season_id, new.end_season_id, new.acquisition_type)
        is not distinct from
        (old.id, old.team_id, old.rider_id, old.start_season_id, old.end_season_id, old.acquisition_type)
      and exists (
        select 1
        from public.seasons as target
        join public.seasons as contract_end
          on contract_end.id = old.end_season_id and contract_end.game_year >= target.game_year
        where target.id = old.start_season_id and target.game_year >= 6
          and target.status = 'active' and target.current_day_number = 1
      )
    then
      return new;
    end if;
  end if;
$guard$;
begin
  select replace(pg_catalog.pg_get_functiondef(v_signature), chr(13), '')
  into v_definition;

  if position(v_guard in v_definition) > 0 then
    return;
  end if;
  if cardinality(string_to_array(v_definition, v_anchor)) <> 2
    or position('and shorter.game_year between first.game_year and previous.game_year' in v_definition) = 0
  then
    raise exception 'Unexpected rider contract capacity guard; rollover migration cancelled.';
  end if;

  execute replace(v_definition, v_anchor, v_anchor || E'\n' || v_guard);
end;
$migration$;

commit;
