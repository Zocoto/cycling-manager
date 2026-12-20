begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';

-- Ordered by season day (newest persisted day first), never by UUID or
-- updated_at. The indexed lookup covers the usual case without reading any
-- historical rows. Only a gap in today's snapshot needs the fallback.
create or replace function public.get_race_calendar_conditions(
  p_rider_ids uuid[],
  p_morale_day_ids uuid[],
  p_form_day_id uuid
)
returns table (rider_id uuid, morale numeric, form numeric, updated_at timestamptz)
language sql stable security invoker
set search_path = ''
as $$
  select requested.id,
    coalesce(persisted.morale, (
      select older.morale
      from unnest(p_morale_day_ids[2:]) with ordinality as days(id, priority)
      join public.rider_condition_states as older
        on older.rider_id = requested.id and older.season_day_id = days.id
      order by days.priority
      limit 1
    ))::numeric,
    (case when p_form_day_id = p_morale_day_ids[1]
      then persisted.form else effective.form end)::numeric,
    case when p_form_day_id = p_morale_day_ids[1]
      then persisted.updated_at else effective.updated_at end
  from (select distinct id from unnest(p_rider_ids) as riders(id)) as requested
  left join public.rider_condition_states as persisted
    on persisted.rider_id = requested.id
    and persisted.season_day_id = p_morale_day_ids[1]
  left join public.rider_condition_states as effective
    on effective.rider_id = requested.id
    and effective.season_day_id = nullif(p_form_day_id, p_morale_day_ids[1])
  order by requested.id;
$$;

revoke all on function public.get_race_calendar_conditions(uuid[], uuid[], uuid)
  from public, anon, authenticated;
grant execute on function public.get_race_calendar_conditions(uuid[], uuid[], uuid)
  to service_role;

-- A national selection's registration ID is not a club ID. Limit the
-- caller to their own current roster, without exposing contract details.
create or replace function public.get_my_active_race_rider_ids(p_team_id uuid)
returns table (rider_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select distinct contract.rider_id
  from public.rider_contracts as contract
  where (select public.current_user_manages_team(p_team_id))
    and contract.team_id = p_team_id
    and contract.status = 'active';
$$;

revoke all on function public.get_my_active_race_rider_ids(uuid) from public, anon, service_role;
grant execute on function public.get_my_active_race_rider_ids(uuid) to authenticated;

commit;
