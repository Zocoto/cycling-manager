begin;
set local statement_timeout = '5s';
set local lock_timeout = '500ms';

create or replace function public.get_current_team_sponsor_objective_races()
returns table (race_edition_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with current_objectives as materialized (
    select objective.id, objective.season_id,
      nullif(objective.target_details ->> 'raceEditionId', '') as target_edition_id,
      nullif(objective.target_details ->> 'raceId', '') as target_race_id
    from public.sporting_directors as director
    join public.team_manager_assignments as assignment
      on assignment.sporting_director_id = director.id
     and assignment.role = 'general_manager'
     and assignment.status = 'active'
    join public.seasons as season on season.status = 'active'
    join public.team_sponsor_contracts as contract
      on contract.team_id = assignment.team_id
     and contract.role = 'principal'
     and contract.status = 'active'
    join public.sponsor_objectives as objective
      on objective.sponsor_offer_id = contract.sponsor_offer_id
     and objective.season_id = season.id
     and objective.objective_type = 'race_result'
     and objective.status = 'active'
    where director.auth_user_id = auth.uid()
      and director.status = 'active'
  )
  select link.race_edition_id
  from current_objectives as objective
  join public.race_result_objectives as link on link.objective_id = objective.id

  union

  -- The sponsor project also matches older targets stored only in the annual snapshot.
  select edition.id
  from current_objectives as objective
  join public.race_editions as edition
    on edition.season_id = objective.season_id
   and (
     edition.id = case when pg_input_is_valid(objective.target_edition_id, 'uuid')
       then objective.target_edition_id::uuid end
     or (
       objective.target_edition_id is null
       and edition.race_id = case when pg_input_is_valid(objective.target_race_id, 'uuid')
         then objective.target_race_id::uuid end
     )
   );
$$;

create function public.get_current_dashboard_race_calendar_window(
  p_season_id uuid,
  p_current_day_number integer,
  p_horizon_days integer,
  p_reputation_points integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
set statement_timeout = '4s'
as $$
  with window_end as (
    select p_current_day_number::bigint + greatest(0, least(p_horizon_days, 7)) as day_number
  ), days as materialized (
    select day.id, day.day_number, day.calendar_date, day.label
    from public.season_days as day where day.season_id = p_season_id
  ), registrations as materialized (
    select * from public.get_current_team_calendar_registrations()
  ), sponsor_objectives as materialized (
    select * from public.get_current_team_calendar_sponsor_objective_races()
  ), in_window as (
    select distinct stage.race_edition_id
    from days as day
    cross join window_end
    join public.stages as stage on stage.season_day_id = day.id
    where day.day_number between p_current_day_number and window_end.day_number
      and stage.status <> 'cancelled'
      and stage.day_slot in ('early', 'late')
  ), visible_editions as materialized (
    select edition.id, edition.race_id, edition.host_country_id, edition.race_category_id,
      edition.display_name, edition.status, edition.registration_closes_at,
      edition.wildcard_closes_at, edition.withdrawal_closes_at, edition.minimum_reputation,
      edition.registration_policy,
      (upcoming.race_edition_id is not null) as has_window_stage,
      exists (select 1 from sponsor_objectives as objective where objective.race_edition_id = edition.id) as sponsor_target,
      coalesce(race.competition_type = 'standard' and registration.registration_status = 'accepted'
        and registration.roster_count < coalesce(category.minimum_roster_size, 1), false) as short_roster,
      coalesce(p_reputation_points < 30 and race.competition_type = 'standard'
        and registration.race_edition_id is null
        and edition.registration_policy = 'open' and edition.minimum_reputation <= p_reputation_points
        and coalesce(case when category.code = 'elite' then edition.wildcard_closes_at
          else edition.registration_closes_at end, 'infinity'::timestamptz) > statement_timestamp(), false) as rookie_registration
    from public.get_current_team_visible_calendar_edition_ids(p_season_id) as visible
    join public.race_editions as edition on edition.id = visible.race_edition_id
    join public.races as race on race.id = edition.race_id
    join public.race_categories as category on category.id = edition.race_category_id
    left join in_window as upcoming on upcoming.race_edition_id = edition.id
    left join registrations as registration on registration.race_edition_id = edition.id
    where edition.season_id = p_season_id
      and edition.status in ('planned', 'registration_open', 'registration_closed')
  ), candidate_stages as materialized (
    select stage.id, stage.race_edition_id, stage.season_day_id, stage.stage_number,
      stage.name, stage.stage_type, stage.status, stage.profile_type, stage.profile_variant,
      stage.distance_km, stage.day_slot, stage.departure_at, day.day_number
    from visible_editions as edition
    join public.stages as stage on stage.race_edition_id = edition.id
    join days as day on day.id = stage.season_day_id
    where (edition.has_window_stage or edition.sponsor_target or edition.short_roster or edition.rookie_registration)
      and stage.status <> 'cancelled'
      and stage.day_slot in ('early', 'late')
  ), stage_bounds as (
    select stage.race_edition_id, min(stage.day_number) as first_day, max(stage.day_number) as last_day
    from candidate_stages as stage group by stage.race_edition_id
  ), selected_editions as materialized (
    select edition.id, edition.race_id, edition.host_country_id, edition.race_category_id,
      edition.display_name, edition.status, edition.registration_closes_at,
      edition.wildcard_closes_at, edition.withdrawal_closes_at, edition.minimum_reputation,
      edition.registration_policy, bounds.first_day, bounds.last_day,
      (bounds.first_day between p_current_day_number and window_end.day_number) as starts_in_window
    from visible_editions as edition
    join stage_bounds as bounds on bounds.race_edition_id = edition.id
    cross join window_end
    where bounds.first_day between p_current_day_number and window_end.day_number
      or edition.sponsor_target or edition.short_roster
      or (edition.rookie_registration and bounds.last_day >= p_current_day_number)
  ), editions as (
    select id, race_id, host_country_id, race_category_id, display_name, status,
      registration_closes_at, wildcard_closes_at, withdrawal_closes_at, minimum_reputation, registration_policy
    from selected_editions
  ), stages as (
    select stage.id, stage.race_edition_id, stage.season_day_id, stage.stage_number,
      stage.name, stage.stage_type, stage.status, stage.profile_type, stage.profile_variant,
      stage.distance_km, stage.day_slot, stage.departure_at
    from candidate_stages as stage
    join selected_editions as edition on edition.id = stage.race_edition_id
    -- Distant targets and alerts need the departure and finish, including tied slots.
    where edition.starts_in_window or stage.day_number in (edition.first_day, edition.last_day)
  ), races as materialized (
    select race.id, race.country_id, race.name, race.short_name, race.race_format,
      race.slug, race.competition_type, race.is_grand_tour, race.is_monument
    from public.races as race
    where race.id in (select edition.race_id from selected_editions as edition)
  ), categories as (
    select category.id, category.code, category.name, category.prestige_rank,
      category.minimum_roster_size, category.maximum_roster_size
    from public.race_categories as category
    where category.id in (select edition.race_category_id from selected_editions as edition)
  ), countries as (
    select country.id, country.name, country.iso_alpha2, country.continent_code
    from public.countries as country
    where country.id in (
      select race.country_id from races as race
      union
      select edition.host_country_id from selected_editions as edition where edition.host_country_id is not null
    )
  ), regional_race_context as (
    select team_country_code, team_continent_code, is_amateur
    from public.get_current_team_race_access_context()
  )
  select jsonb_build_object(
    'editions', coalesce((select jsonb_agg(edition order by edition.id) from editions as edition), '[]'::jsonb),
    'races', coalesce((select jsonb_agg(race) from races as race), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(category) from categories as category), '[]'::jsonb),
    'stages', coalesce((select jsonb_agg(stage order by stage.race_edition_id, stage.stage_number, stage.id) from stages as stage), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(day order by day.day_number) from days as day), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(country) from countries as country), '[]'::jsonb),
    'registrations', coalesce((select jsonb_agg(registration) from registrations as registration
      where registration.race_edition_id in (select id from selected_editions)), '[]'::jsonb),
    'sponsorObjectives', coalesce((select jsonb_agg(objective) from sponsor_objectives as objective
      where objective.race_edition_id in (select id from selected_editions)), '[]'::jsonb),
    'regionalRaceContext', coalesce((select jsonb_agg(context) from regional_race_context as context), '[]'::jsonb)
  );
$$;

revoke all on function public.get_current_dashboard_race_calendar_window(uuid, integer, integer, integer)
  from public, anon, service_role;
grant execute on function public.get_current_dashboard_race_calendar_window(uuid, integer, integer, integer)
  to authenticated;

commit;
