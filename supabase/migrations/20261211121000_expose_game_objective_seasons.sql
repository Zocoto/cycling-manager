create function public.get_current_game_objectives_with_seasons()
returns table (
  objective_key text,
  objective_type text,
  objective_group text,
  title text,
  description text,
  current_value integer,
  target_value integer,
  reward_cash numeric,
  reward_experience integer,
  reward_reputation numeric,
  reward_item_name text,
  reward_item_kind text,
  display_order integer,
  claimed_at timestamptz,
  is_completed boolean,
  season_number integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select objective.*,
    case
      when objective.claimed_at is not null then claim_season.game_year
      else current_season.game_year
    end as season_number
  from public.get_current_game_objectives() as objective
  join public.sporting_directors as director
    on director.auth_user_id = auth.uid() and director.status = 'active'
  left join public.game_objective_claims as claim
    on claim.sporting_director_id = director.id and claim.objective_key = objective.objective_key
  left join public.team_seasons as claim_team_season on claim_team_season.id = claim.team_season_id
  left join public.seasons as claim_season on claim_season.id = claim_team_season.season_id
  left join (
    select season.game_year
    from public.seasons as season
    where season.status = 'active'
    order by season.game_year desc
    limit 1
  ) as current_season on true
  order by objective.display_order, objective.objective_key;
$$;

revoke all on function public.get_current_game_objectives_with_seasons() from public, anon;
grant execute on function public.get_current_game_objectives_with_seasons() to authenticated, service_role;

comment on function public.get_current_game_objectives_with_seasons() is
  'Objectifs de carrière avec la saison de récupération des gains ou, à défaut de récupération, la saison affichée pour la progression.';
