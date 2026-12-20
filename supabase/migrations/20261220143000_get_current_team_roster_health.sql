begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- The squad page and its export only need a snapshot. Restrict every lookup
-- to the authenticated manager's active roster, including after a transfer.
create or replace function public.get_current_team_roster_health()
returns json
language sql stable security definer set search_path = ''
as $$
  with context as (
    select team.id as team_id, ts.display_name, s.id as season_id, s.game_year,
           coalesce(s.current_day_number, 1) as current_day
    from public.sporting_directors d
    join public.team_manager_assignments a on a.sporting_director_id = d.id
      and a.role = 'general_manager' and a.status = 'active'
    join public.teams team on team.id = a.team_id and team.status = 'active'
    join public.seasons s on s.status = 'active'
    join public.team_seasons ts on ts.team_id = team.id and ts.season_id = s.id
    where d.auth_user_id = (select auth.uid()) and d.status = 'active'
  )
  select json_build_object(
    'teamName', ctx.display_name, 'gameYear', ctx.game_year,
    'currentDayNumber', ctx.current_day,
    'riders', coalesce((
      select json_agg(json_build_object(
        'id', r.id, 'heightCm', r.height_cm, 'weightKg', r.weight_kg,
        'baselineWeightKg', r.baseline_weight_kg, 'personalityKey', r.personality_key,
        'seasonRaceDays', ratings.season_race_days,
        'form', coalesce(latest.form, 75), 'fatigue', coalesce(latest.fatigue, 0),
        'morale', coalesce(latest.morale, 60),
        'abilityCodes', array(
          select ability_code from public.rider_special_abilities where rider_id = r.id
        ),
        'moraleEvents', array(
          select json_build_object('label', e.description, 'delta', e.applied_delta,
                                   'occurredAt', e.occurred_at)
          from public.rider_morale_events e
          where e.rider_id = r.id order by e.occurred_at desc limit 8
        ),
        'injury', (
          select json_build_object('code', i.diagnosis_code, 'expectedRecoveryAt', i.expected_recovery_at)
          from public.rider_injuries i
          where i.rider_id = r.id and i.status = 'active' and i.expected_recovery_at > now()
          order by i.expected_recovery_at desc limit 1
        ),
        'formCamp', (
          select json_build_object('type', c.camp_type, 'startDay', c.start_day_number,
                                   'endDay', c.end_day_number)
          from public.rider_form_camps c
          where c.rider_id = r.id and c.season_id = ctx.season_id
            and c.status in ('planned', 'active') and c.camp_type in ('classic', 'premium')
            and c.end_day_number >= ctx.current_day
          order by c.start_day_number desc limit 1
        )
      ))
      from public.rider_contracts rc
      join public.riders r on r.id = rc.rider_id
      left join public.rider_season_ratings ratings
        on ratings.rider_id = r.id and ratings.season_id = ctx.season_id
      left join lateral (
        select state.form, state.fatigue, state.morale
        from public.season_days sd
        join public.rider_condition_states state on state.season_day_id = sd.id and state.rider_id = r.id
        where sd.season_id = ctx.season_id and sd.day_number <= ctx.current_day
        order by sd.day_number desc limit 1
      ) latest on true
      where rc.team_id = ctx.team_id and rc.status = 'active'
    ), '[]'::json)
  )
  from context ctx;
$$;

revoke all on function public.get_current_team_roster_health() from public, anon;
grant execute on function public.get_current_team_roster_health() to authenticated;

commit;
