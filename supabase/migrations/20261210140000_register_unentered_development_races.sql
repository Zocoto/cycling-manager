begin;

set local lock_timeout = '1s';
set local statement_timeout = '8s';

create function public.register_unentered_current_development_races(p_updates jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '8s'
as $$
declare
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
  v_team_id uuid;
  v_season_id uuid;
  v_edition_ids uuid[];
  v_locked_edition_ids uuid[];
  v_pending jsonb;
begin
  if auth.uid() is null then
    raise exception 'Vous devez être authentifié.';
  end if;

  if jsonb_typeof(p_updates) is distinct from 'array' then
    raise exception 'La liste des inscriptions juniors est invalide.';
  end if;
  if jsonb_array_length(p_updates) not between 1 and 100 or exists (
    select 1
    from jsonb_array_elements(p_updates) as selection(value)
    where jsonb_typeof(selection.value) <> 'object'
      or coalesce(selection.value ->> 'raceEditionId', '') !~* v_uuid_pattern
      or case when jsonb_typeof(selection.value -> 'riderIds') = 'array'
        then jsonb_array_length(selection.value -> 'riderIds') not between 1 and 6
        else true
      end
  ) then
    raise exception 'La liste des inscriptions juniors est invalide.';
  end if;

  select array_agg(distinct (selection.value ->> 'raceEditionId')::uuid) into v_edition_ids
  from jsonb_array_elements(p_updates) as selection(value);
  if cardinality(v_edition_ids) <> jsonb_array_length(p_updates) then
    raise exception 'Une épreuve ne peut apparaître qu’une fois dans la validation.';
  end if;

  select team.id, team.season_id into v_team_id, v_season_id
  from public.development_teams as team
  join public.seasons as season on season.id = team.season_id and season.status = 'active'
  where team.status = 'active' and public.current_user_manages_team(team.team_id)
  limit 1;
  if v_team_id is null then
    raise exception 'Constituez d’abord votre Development Team.';
  end if;

  -- The manual registration uses the same edition row lock. Read the
  -- registrations in a subsequent statement so a concurrent commit is visible.
  select array(
    select edition.id
    from public.development_race_editions as edition
    join public.seasons as season on season.id = edition.season_id and season.status = 'active'
    where edition.id = any(v_edition_ids) and edition.season_id = v_season_id
      and edition.competition_type = 'open' and edition.selection_mode = 'manual'
      and edition.status = 'planned' and edition.start_day_number > coalesce(season.current_day_number, 1)
    order by edition.id
    for update of edition
  ) into v_locked_edition_ids;

  select jsonb_agg(selection.value order by edition.id) into v_pending
  from jsonb_array_elements(p_updates) as selection(value)
  join public.development_race_editions as edition on edition.id = (selection.value ->> 'raceEditionId')::uuid
  join public.seasons as season on season.id = edition.season_id and season.status = 'active'
  where edition.id = any(v_locked_edition_ids)
    and edition.start_day_number > coalesce(season.current_day_number, 1)
    and not exists (
      select 1
      from public.development_race_registrations as registration
      where registration.development_team_id = v_team_id and registration.race_edition_id = edition.id
    );

  if v_pending is null then
    return 0;
  end if;
  return public.register_current_development_races(v_pending);
end;
$$;

revoke all on function public.register_unentered_current_development_races(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.register_unentered_current_development_races(jsonb) to authenticated;

notify pgrst, 'reload schema';

commit;
