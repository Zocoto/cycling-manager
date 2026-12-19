begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

create or replace function private.remove_obsolete_cloned_stage_segments(
  p_source_season_id uuid,
  p_target_season_id uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.seasons
    where id = p_target_season_id and game_year >= 5 and status = 'planned'
  ) then
    return;
  end if;

  with sources as (
    select edition.id, edition.race_id, max(stage.stage_number)::integer as stage_count
    from public.race_editions as edition
    join public.stages as stage on stage.race_edition_id = edition.id
    where edition.season_id = p_source_season_id
    group by edition.id
  ), mapping as (
    select target_stage.id as target_id, source_stage.id as source_id
    from sources
    join public.race_editions as target_edition
      on target_edition.race_id = sources.race_id
      and target_edition.season_id = p_target_season_id
    join public.races as race on race.id = target_edition.race_id and race.competition_type = 'standard'
    join public.stages as target_stage on target_stage.race_edition_id = target_edition.id
    join public.stages as source_stage on source_stage.race_edition_id = sources.id
      and source_stage.stage_number = case
        when target_stage.stage_number <= sources.stage_count then target_stage.stage_number
        else ((target_stage.stage_number - 1) % sources.stage_count) + 1
      end
    where target_stage.status = 'planned'
      and target_edition.status in ('planned', 'registration_open', 'registration_closed')
      and not exists (
        select 1 from private.grand_tour_profile_rotations as rotation
        where rotation.race_edition_id = target_edition.id
      )
      and exists (select 1 from public.stage_segments where stage_id = source_stage.id)
      and not exists (select 1 from public.stage_results where stage_id = target_stage.id)
      and not exists (select 1 from public.official_stage_simulations where stage_id = target_stage.id)
  ), obsolete_segments as (
    delete from public.stage_segments as target_segment
    using mapping
    where target_segment.stage_id = mapping.target_id
      and not exists (
        select 1 from public.stage_segments as source_segment
        where source_segment.stage_id = mapping.source_id
          and source_segment.segment_number = target_segment.segment_number
      )
    returning target_segment.id
  )
  -- The segment upsert reuses IDs, so a prime absent from the source can
  -- outlive its climb or sprint. Match the same key used by the prime upsert.
  delete from public.stage_segment_primes as target_prime
  using mapping, public.stage_segments as target_segment, public.stage_segments as source_segment
  where target_segment.stage_id = mapping.target_id
    and source_segment.stage_id = mapping.source_id
    and source_segment.segment_number = target_segment.segment_number
    and target_prime.stage_segment_id = target_segment.id
    and not exists (
      select 1 from public.stage_segment_primes as source_prime
      where source_prime.stage_segment_id = source_segment.id
        and source_prime.prime_type = target_prime.prime_type
    );
end;
$$;

commit;
