begin;
set local lock_timeout = '1s';
set local statement_timeout = '12s';

create or replace function private.repair_unstarted_stage_prime_placements(p_season_id uuid)
returns void
language sql
security definer
set search_path = ''
as $function$
  with eligible_stages as (
    select stage.id
    from public.race_editions edition
    join public.races race on race.id = edition.race_id
    join public.stages stage on stage.race_edition_id = edition.id
    where edition.season_id = p_season_id
      and edition.status in ('planned', 'registration_open', 'registration_closed', 'in_progress')
      and race.competition_type = 'standard' and race.race_format = 'stage_race'
      and stage.stage_type = 'road' and stage.status = 'planned'
      and stage.departure_at > statement_timestamp() + interval '2 minutes'
      and not exists (select 1 from public.official_stage_simulations locked where locked.stage_id = stage.id)
      and not exists (select 1 from public.official_stage_simulation_claims claim where claim.stage_id = stage.id)
      and not exists (select 1 from public.stage_results result where result.stage_id = stage.id)
  ), sectors as (
    select segment.id, segment.stage_id, segment.segment_number, segment.distance_km,
           segment.terrain_type = 'climb' and segment.average_gradient_pct > 0 as uphill,
           segment.terrain_type = 'flat' and segment.average_gradient_pct = 0 as flat
    from public.stage_segments segment
    join eligible_stages stage on stage.id = segment.stage_id
  ), positions as materialized (
    select sector.*,
           sum(distance_km) over stage_order as end_km,
           count(*) filter (where not uphill) over stage_order as climb_run,
           uphill and not lead(uphill, 1, false) over stage_order as summit,
           flat and lead(id) over stage_order is not null as sprint_sector
    from sectors sector
    window stage_order as (partition by stage_id order by segment_number)
  ), misplaced as materialized (
    select prime.id as prime_id, prime.prime_type, position.*
    from positions position
    join public.stage_segment_primes prime on prime.stage_segment_id = position.id
    where (prime.prime_type = 'mountain' and not position.summit)
       or (prime.prime_type = 'intermediate_sprint' and not position.sprint_sector)
  ), mountain_moves as (
    -- If the ascent was split, carry its existing GPM to the real summit.
    -- Ignore stale markers on flats/descents and keep a GPM already at the top.
    select distinct on (summit.id) old_prime.prime_id, summit.id as target_id
    from misplaced old_prime
    join positions summit on summit.stage_id = old_prime.stage_id
      and summit.climb_run = old_prime.climb_run and summit.summit
    where old_prime.prime_type = 'mountain' and old_prime.uphill
      and not exists (
        select 1 from public.stage_segment_primes prime
        where prime.stage_segment_id = summit.id and prime.prime_type = 'mountain'
      )
    order by summit.id, old_prime.segment_number desc
  ), sprint_moves as (
    -- One misplaced sprint can be saved if the stage has no valid sprint.
    select distinct on (old_prime.stage_id) old_prime.prime_id, flat.id as target_id
    from misplaced old_prime
    join positions flat on flat.stage_id = old_prime.stage_id and flat.sprint_sector
    where old_prime.prime_type = 'intermediate_sprint'
      and not exists (
        select 1 from positions sector
        join public.stage_segment_primes prime on prime.stage_segment_id = sector.id
        where sector.stage_id = old_prime.stage_id and sector.sprint_sector
          and prime.prime_type = 'intermediate_sprint'
      )
    order by old_prime.stage_id, abs(old_prime.end_km - flat.end_km), flat.segment_number, old_prime.segment_number
  ), moves as materialized (
    select * from mountain_moves
    union all
    select * from sprint_moves
  ), moved as (
    update public.stage_segment_primes prime
    set stage_segment_id = move.target_id
    from moves move
    where prime.id = move.prime_id
  )
  delete from public.stage_segment_primes prime
  using misplaced old_prime
  where prime.id = old_prime.prime_id
    and not exists (select 1 from moves move where move.prime_id = prime.id);
$function$;

revoke all on function private.repair_unstarted_stage_prime_placements(uuid) from public, anon, authenticated;

do $migration$
declare
  v_source text := replace(pg_get_functiondef('public.provision_season_race_calendar(uuid,uuid)'::regprocedure), chr(13), '');
  v_anchor constant text := E'  perform private.refresh_cobbles_hills_profile_labels(p_target_season_id);\nend;';
  v_hook constant text := '  perform private.repair_unstarted_stage_prime_placements(p_target_season_id);';
  v_season_id uuid;
begin
  -- Run after all route overrides, including future copies of archived editions.
  if strpos(v_source, v_hook) = 0 then
    if length(v_source) - length(replace(v_source, v_anchor, '')) <> length(v_anchor) then
      raise exception 'Unexpected final race calendar provisioning hook';
    end if;
    execute replace(v_source, v_anchor, replace(v_anchor, E'\nend;', E'\n' || v_hook || E'\nend;'));
  end if;

  for v_season_id in select id from public.seasons where status in ('active', 'planned') loop
    perform private.repair_unstarted_stage_prime_placements(v_season_id);
  end loop;
end;
$migration$;

commit;
