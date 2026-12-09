begin;

create function public.get_current_dashboard_race_calendar_catalog(p_season_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with editions as materialized (
    select edition.id, edition.race_id, edition.host_country_id, edition.race_category_id,
      edition.display_name, edition.status, edition.registration_closes_at,
      edition.wildcard_closes_at, edition.withdrawal_closes_at, edition.minimum_reputation,
      edition.registration_policy
    from public.get_current_team_visible_calendar_edition_ids(p_season_id) as visible
    join public.race_editions as edition on edition.id = visible.race_edition_id
    where edition.season_id = p_season_id
      and edition.status in ('planned', 'registration_open', 'registration_closed')
  ), races as materialized (
    select race.id, race.country_id, race.name, race.short_name, race.race_format,
      race.slug, race.competition_type, race.is_grand_tour, race.is_monument
    from public.races as race
    where race.id in (select edition.race_id from editions as edition)
  ), categories as (
    select category.id, category.code, category.name, category.prestige_rank,
      category.minimum_roster_size, category.maximum_roster_size
    from public.race_categories as category
    where category.id in (select edition.race_category_id from editions as edition)
  ), stages as (
    select stage.id, stage.race_edition_id, stage.season_day_id, stage.stage_number,
      stage.name, stage.stage_type, stage.status, stage.profile_type, stage.profile_variant,
      stage.distance_km, stage.day_slot, stage.departure_at
    from public.stages as stage
    join editions as edition on edition.id = stage.race_edition_id
    where stage.status <> 'cancelled'
  ), days as (
    select day.id, day.day_number, day.calendar_date, day.label
    from public.season_days as day where day.season_id = p_season_id
  ), countries as (
    select country.id, country.name, country.iso_alpha2, country.continent_code
    from public.countries as country
    where country.id in (
      select race.country_id from races as race
      union
      select edition.host_country_id from editions as edition
      where edition.host_country_id is not null
    )
  )
  select jsonb_build_object(
    'editions', coalesce((select jsonb_agg(edition order by edition.id) from editions as edition), '[]'::jsonb),
    'races', coalesce((select jsonb_agg(race) from races as race), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(category) from categories as category), '[]'::jsonb),
    'stages', coalesce((select jsonb_agg(stage order by stage.race_edition_id, stage.stage_number, stage.id) from stages as stage), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(day order by day.day_number) from days as day), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(country) from countries as country), '[]'::jsonb)
  );
$$;

revoke all on function public.get_current_dashboard_race_calendar_catalog(uuid)
  from public, anon;
grant execute on function public.get_current_dashboard_race_calendar_catalog(uuid)
  to authenticated;

commit;
