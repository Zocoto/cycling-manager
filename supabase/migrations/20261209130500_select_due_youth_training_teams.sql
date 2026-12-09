begin;

create function public.get_current_youth_automatic_training_work(
  p_include_due_teams boolean
)
returns table (
  season_id uuid,
  game_year integer,
  current_day_number integer,
  due_team_ids uuid[]
)
language sql
stable
set search_path = ''
as $$
  select season.id,
    season.game_year::integer,
    coalesce(season.current_day_number, 1)::integer,
    case when p_include_due_teams then coalesce((
      select array_agg(distinct rider.team_id order by rider.team_id)
      from public.season_days as day
      join public.youth_academy_riders as rider
        on rider.status in ('active', 'recruited')
      where day.season_id = season.id
        and day.day_number = coalesce(season.current_day_number, 1)
        and (
          (rider.pending_training_mode is not null and (
            rider.pending_training_mode_after_season_id is distinct from season.id
            or coalesce(rider.pending_training_mode_after_day_number, 29)
              <= coalesce(season.current_day_number, 1)
          ))
          or (rider.training_mode = 'automatic' and not exists (
            select 1
            from public.youth_academy_training_sessions as session
            where session.academy_rider_id = rider.id
              and session.season_id = season.id
              and session.season_day_id = day.id
              and session.slot = 'automatic'
          ))
        )
    ), array[]::uuid[]) else array[]::uuid[] end
  from public.seasons as season
  where season.status = 'active';
$$;

revoke all on function public.get_current_youth_automatic_training_work(boolean)
  from public, anon, authenticated;
grant execute on function public.get_current_youth_automatic_training_work(boolean)
  to service_role;

commit;
