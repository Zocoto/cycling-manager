begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- The rollover writes this source in bulk. Keep the existing event sources and
-- avoid validating the entire event history during installation.
do $migration$
declare
  v_source_check text;
begin
  select pg_get_expr(conbin, conrelid) into strict v_source_check
  from pg_constraint
  where conrelid = 'public.rider_morale_events'::regclass
    and conname = 'rider_morale_events_source_allowed';

  if position('''season_break''' in v_source_check) = 0 then
    alter table public.rider_morale_events drop constraint rider_morale_events_source_allowed;
    execute 'alter table public.rider_morale_events add constraint rider_morale_events_source_allowed check (('
      || v_source_check || ') or source_type = ''season_break'') not valid';
  end if;
end;
$migration$;

create or replace function public.apply_season_break_recovery(
  p_source_season_id uuid,
  p_target_season_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_game_year integer;
  v_target_game_year integer;
  v_target_day_id uuid;
  v_recovered_rider_count integer := 0;
  v_healed_injury_count integer := 0;
begin
  select season.game_year into v_source_game_year
  from public.seasons as season
  where season.id = p_source_season_id;

  select season.game_year into v_target_game_year
  from public.seasons as season
  where season.id = p_target_season_id;

  if v_source_game_year is null or v_target_game_year is null
    or v_target_game_year <> v_source_game_year + 1 then
    raise exception 'La récupération de trêve exige deux saisons consécutives.';
  end if;

  select day.id into v_target_day_id
  from public.season_days as day
  where day.season_id = p_target_season_id
    and day.day_number = 1;

  if v_target_day_id is null then
    raise exception 'Le premier jour de la saison cible est introuvable.';
  end if;

  -- The fatigue-floor trigger requires injuries to be closed before restoring form.
  update public.rider_injuries as injury
  set status = 'recovered',
    recovered_at = coalesce(injury.recovered_at, now()),
    updated_at = now()
  where injury.status = 'active'
    and exists (
      select 1
      from public.rider_season_ratings as rating
      where rating.rider_id = injury.rider_id
        and rating.season_id = p_target_season_id
    );
  get diagnostics v_healed_injury_count = row_count;

  with latest_source_conditions as (
    select distinct on (state.rider_id)
      state.rider_id, state.form
    from public.rider_condition_states as state
    join public.season_days as condition_day on condition_day.id = state.season_day_id
    where condition_day.season_id = p_source_season_id
    order by state.rider_id, condition_day.day_number desc, state.updated_at desc
  )
  insert into public.rider_condition_states (rider_id, season_day_id, form, fatigue, source)
  select rating.rider_id, v_target_day_id,
    least(100, round(coalesce(previous_condition.form, 75)
      + (100 - coalesce(previous_condition.form, 75)) * 0.5, 2)),
    0, 'season_break'
  from public.rider_season_ratings as rating
  left join latest_source_conditions as previous_condition on previous_condition.rider_id = rating.rider_id
  where rating.season_id = p_target_season_id
  on conflict (rider_id, season_day_id) do update set
    form = excluded.form,
    fatigue = excluded.fatigue,
    source = excluded.source,
    updated_at = now();
  get diagnostics v_recovered_rider_count = row_count;

  -- A promoted junior can already have an opening morale from the academy.
  -- For returning riders, carry the latest morale from the previous season.
  with latest_source_morale as (
    select distinct on (state.rider_id) state.rider_id, state.morale
    from public.rider_condition_states as state
    join public.season_days as day on day.id = state.season_day_id
    where day.season_id = p_source_season_id
    order by state.rider_id, day.day_number desc, state.updated_at desc
  ), opening_morale as (
    select state.rider_id, coalesce(previous.morale, state.morale) as morale_before
    from public.rider_condition_states as state
    join public.rider_season_ratings as rating on rating.rider_id = state.rider_id
      and rating.season_id = p_target_season_id
    left join latest_source_morale as previous on previous.rider_id = state.rider_id
    where state.season_day_id = v_target_day_id
  ), new_events as (
    insert into public.rider_morale_events (
      rider_id, season_day_id, source_type, source_reference, requested_delta,
      applied_delta, morale_before, morale_after, description
    )
    select rider_id, v_target_day_id, 'season_break', p_target_season_id::text, 10,
      least(10, 100 - morale_before), morale_before, least(100, morale_before + 10),
      'Repos pendant la trêve de l’intersaison.'
    from opening_morale
    on conflict (rider_id, source_type, source_reference) do nothing
    returning rider_id, morale_after
  )
  update public.rider_condition_states as state
  set morale = event.morale_after, updated_at = now()
  from new_events as event
  where state.rider_id = event.rider_id and state.season_day_id = v_target_day_id;

  return jsonb_build_object(
    'recoveredRiderCount', v_recovered_rider_count,
    'healedInjuryCount', v_healed_injury_count
  );
end;
$$;

comment on function public.apply_season_break_recovery(uuid, uuid) is
  'Récupère la moitié de la forme manquante et jusqu’à 10 points de moral, annule la fatigue et guérit les blessures à la trêve.';

commit;
