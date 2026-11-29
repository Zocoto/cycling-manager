-- Five real rendezvous on J24. Historical seasons and Olympic events retain
-- their original schedule; every other race retains the strict 14/18 h guard.
begin;
set local lock_timeout = '500ms';
set local statement_timeout = '10s';
set local application_name = 'nations-cup-showcase-20261129';

create or replace function private.nations_cup_showcase_hour(p_slot_key text)
returns integer language sql immutable set search_path = '' as $$
  select case p_slot_key when 'nc-mountain' then 14 when 'nc-hills' then 15
    when 'nc-sprint' then 16 when 'nc-cobbles' then 17 when 'nc-time-trial' then 18 end;
$$;

create or replace function private.nations_cup_showcase_departure(p_edition_id uuid, p_day_id uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select (day.calendar_date::timestamp + make_interval(hours => private.nations_cup_showcase_hour(heat.slot_key)))
    at time zone 'Europe/Paris'
  from public.race_editions edition
  join public.seasons season on season.id = edition.season_id
  join public.races race on race.id = edition.race_id and race.competition_type = 'nations_cup'
  join public.national_federation_nations_cup_heats heat
    on heat.season_id = season.id and heat.race_edition_id = edition.id and heat.race_id = race.id
  join public.season_days day on day.id = p_day_id and day.season_id = season.id and day.day_number = 24
  where edition.id = p_edition_id and season.game_year >= 6 and season.game_year % 4 <> 0
    and private.nations_cup_showcase_hour(heat.slot_key) is not null
    -- An already frozen legacy race keeps its previously valid canonical slot.
    -- Newly simulated 15/16/17 h races still resolve to the new expected time.
    and not exists (
      select 1 from public.stages frozen where frozen.race_edition_id = edition.id and frozen.stage_number = 1
        and (frozen.status <> 'planned'
          or exists(select 1 from public.stage_results result where result.stage_id = frozen.id)
          or exists(select 1 from public.official_stage_simulations simulation where simulation.stage_id = frozen.id))
        and frozen.departure_at = (day.calendar_date::timestamp
          + case frozen.day_slot when 'early' then time '14:00' else time '18:00' end) at time zone 'Europe/Paris'
    );
$$;
revoke all on function private.nations_cup_showcase_hour(text),
  private.nations_cup_showcase_departure(uuid,uuid) from public, anon, authenticated;

-- Replace only reviewed anchors in the current functions, preserving every
-- later calendar, federation, deadline and Olympic fix. A drift aborts atomically.
do $patch$
declare v_patch record; v_definition text; v_count integer;
begin
  for v_patch in select * from (values
    ('public.enforce_international_elite_stage_calendar()',
      $old$  v_day_number smallint;$old$,
      $new$  v_day_number smallint;
  v_showcase_departure timestamptz;$new$),
    ('public.enforce_international_elite_stage_calendar()',
      $old$  if v_category_code = 'elite' then$old$,
      $new$  -- nc_showcase_before_guard_v1: only a linked S6+ non-Olympic J24 heat.
  if v_competition_type = 'nations_cup' and v_game_year >= 6 and v_game_year % 4 <> 0 then
    v_showcase_departure := private.nations_cup_showcase_departure(new.race_edition_id, new.season_day_id);
    if v_showcase_departure is not null then
      new.departure_at := v_showcase_departure;
      new.day_slot := case when (v_showcase_departure at time zone 'Europe/Paris')::time = time '14:00'
        then 'early' else 'late' end;
    end if;
  end if;

  if v_category_code = 'elite' then$new$),
    ('private.assert_paris_race_stage_departure(uuid)',
      $old$    (
      day.calendar_date::timestamp
      + case stage.day_slot
          when 'early' then time '14:00'
          when 'late' then time '18:00'
        end
    ) at time zone 'Europe/Paris' as expected_departure_at$old$,
      $new$    case when race.competition_type = 'nations_cup' and season.game_year >= 6 and season.game_year % 4 <> 0
      then private.nations_cup_showcase_departure(edition.id, day.id) end as showcase_departure_at,
    coalesce(case when race.competition_type = 'nations_cup' and season.game_year >= 6 and season.game_year % 4 <> 0
      then private.nations_cup_showcase_departure(edition.id, day.id) end, (
      day.calendar_date::timestamp
      + case stage.day_slot
          when 'early' then time '14:00'
          when 'late' then time '18:00'
        end
    ) at time zone 'Europe/Paris') as expected_departure_at$new$),
    ('private.assert_paris_race_stage_departure(uuid)',
      $old$  join public.seasons as season on season.id = edition.season_id$old$,
      $new$  join public.races as race on race.id = edition.race_id
  join public.seasons as season on season.id = edition.season_id$new$),
    ('private.assert_paris_race_stage_departure(uuid)',
      $old$    or v_stage.expected_departure_at is null$old$,
      $new$    or (v_stage.showcase_departure_at is not null and v_stage.day_slot is distinct from
      case when (v_stage.showcase_departure_at at time zone 'Europe/Paris')::time = time '14:00'
        then 'early' else 'late' end)
    or v_stage.expected_departure_at is null$new$),
    ('public.ensure_professional_nations_cup(uuid)',
      $old$    for v_pool in$old$,
      $new$    -- nc_showcase_generation_v1: keep the existing routes and pool identities.
    if v_season.game_year >= 6 and v_season.game_year % 4 <> 0 then
      select (day.calendar_date::timestamp + make_interval(hours => private.nations_cup_showcase_hour(v_definition.slot_key)))
        at time zone 'Europe/Paris' into v_departure_at
      from public.season_days day where day.id = v_day_id;
    end if;
    for v_pool in$new$),
    ('public.ensure_professional_nations_cup(uuid)',
      $old$      insert into public.race_editions ($old$,
      $new$      -- nc_showcase_frozen_edition_v1: do not reprice, retime or rebuild a frozen event.
      if v_season.game_year >= 6 and v_season.game_year % 4 <> 0 and exists (
        select 1 from public.race_editions frozen_edition
        where frozen_edition.race_id = v_race_id and frozen_edition.season_id = v_season.id
          and (frozen_edition.status not in ('planned','registration_open','registration_closed')
            or exists(select 1 from public.stages frozen_stage where frozen_stage.race_edition_id = frozen_edition.id
              and (frozen_stage.status <> 'planned'
                or exists(select 1 from public.stage_results result where result.stage_id = frozen_stage.id)
                or exists(select 1 from public.official_stage_simulations simulation where simulation.stage_id = frozen_stage.id))))
      ) then continue; end if;
      insert into public.race_editions ($new$),
    ('public.ensure_professional_nations_cup(uuid)',
      $old$        'planned', v_departure_at, v_definition.profile_type, 'late'$old$,
      $new$        'planned', v_departure_at, v_definition.profile_type,
        case when (v_departure_at at time zone 'Europe/Paris')::time = time '14:00' then 'early' else 'late' end$new$)
  ) patches(signature, previous, replacement)
  loop
    select replace(pg_get_functiondef(v_patch.signature::regprocedure),chr(13),'') into v_definition;
    if position(v_patch.replacement in v_definition) > 0 then continue; end if;
    v_count := (length(v_definition)-length(replace(v_definition,v_patch.previous,'')))/length(v_patch.previous);
    if v_count <> 1 then raise exception 'Nations Cup showcase anchor drift: % (%).',v_patch.signature,v_count; end if;
    execute replace(v_definition,v_patch.previous,v_patch.replacement);
  end loop;
end;
$patch$;

-- A small public, season-scoped read for the dashboard. Deduplicate editions
-- before counting, so an extra stage cannot count the same heat twice.
create or replace function public.get_nations_cup_event_progress(p_season_id uuid)
returns table(slot_key text, departure_at timestamptz, heat_count integer,
  completed_count integer, cancelled_count integer, status text)
language sql stable security definer set search_path = '' as $$
  with editions as (
    select heat.slot_key, edition.id, edition.status, min(stage.departure_at) as departure_at
    from public.national_federation_nations_cup_heats heat
    join public.seasons season on season.id = heat.season_id and season.game_year % 4 <> 0
    join public.race_editions edition on edition.id = heat.race_edition_id and edition.season_id = season.id
    join public.races race on race.id = heat.race_id and race.id = edition.race_id and race.competition_type = 'nations_cup'
    left join public.stages stage on stage.race_edition_id = edition.id and stage.status <> 'cancelled'
    where heat.season_id = p_season_id and private.nations_cup_showcase_hour(heat.slot_key) is not null
    group by heat.slot_key,edition.id,edition.status
  )
  select editions.slot_key,min(editions.departure_at),count(*)::integer,
    count(*) filter(where editions.status = 'completed')::integer,
    count(*) filter(where editions.status = 'cancelled')::integer,
    case when bool_and(editions.status = 'cancelled') then 'cancelled'
      when bool_and(editions.status in ('completed','cancelled')) then 'completed'
      when bool_or(editions.status in ('in_progress','completed')
        or (editions.status <> 'cancelled' and editions.departure_at <= now())) then 'in_progress'
      else 'planned' end
  from editions group by editions.slot_key
  order by private.nations_cup_showcase_hour(editions.slot_key);
$$;
revoke all on function public.get_nations_cup_event_progress(uuid) from public, anon;
grant execute on function public.get_nations_cup_event_progress(uuid) to authenticated, service_role;

-- Retiming only: never call ensure_* here, because it also rebuilds routes.
-- Preserve existing stage, segment, prime, roster and preparation identities.
do $retime$
declare v_changed integer; v_altered integer;
begin
  with candidates as materialized (
    select stage.id, private.nations_cup_showcase_departure(edition.id,day.id) as wanted,
      to_jsonb(stage)-'departure_at'-'day_slot' as sporting_row
    from public.stages stage
    join public.race_editions edition on edition.id = stage.race_edition_id
    join public.seasons season on season.id = edition.season_id
    join public.season_days day on day.id = stage.season_day_id
    where season.game_year >= 6 and season.game_year % 4 <> 0 and season.status = 'planned'
      and stage.status = 'planned' and edition.status in ('planned','registration_open','registration_closed')
      and private.nations_cup_showcase_departure(edition.id,day.id) is not null
      and not exists(select 1 from public.stage_results result where result.stage_id = stage.id)
      and not exists(select 1 from public.official_stage_simulations simulation where simulation.stage_id = stage.id)
    for update of stage
  ), updated as (
    update public.stages stage set departure_at = candidate.wanted,
      day_slot = case when (candidate.wanted at time zone 'Europe/Paris')::time = time '14:00' then 'early' else 'late' end
    from candidates candidate where stage.id = candidate.id
      and (stage.departure_at is distinct from candidate.wanted
        or stage.day_slot is distinct from case when (candidate.wanted at time zone 'Europe/Paris')::time = time '14:00' then 'early' else 'late' end)
    returning to_jsonb(stage)-'departure_at'-'day_slot' as sporting_row, candidate.sporting_row as previous_row
  )
  select count(*)::integer,count(*) filter(where sporting_row is distinct from previous_row)::integer
    into v_changed,v_altered from updated;
  if v_altered <> 0 then raise exception 'Nations Cup retiming unexpectedly changed sporting data.'; end if;
  raise notice 'Nations Cup showcase: % planned stages retimed; sporting fields preserved.',v_changed;
end;
$retime$;
notify pgrst, 'reload schema';
commit;
