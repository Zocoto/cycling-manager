begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- One read for the entire scouting map. Match the federation's historical
-- score without refreshing its on-demand, per-country snapshots.
create function public.get_youth_scouting_country_reputation(p_current_season_id uuid)
returns table (country_id uuid, season_name text, uci_rank bigint, federation_score integer)
language sql stable security definer set search_path = '' as $$
  with recent as (
    select s.id, s.name, s.game_year, current_season.game_year as current_year,
      (11 - (current_season.game_year - s.game_year))::numeric as weight
    from public.seasons s
    join public.seasons current_season on current_season.id = p_current_season_id
    where s.status in ('active', 'completed')
      and s.game_year between current_season.game_year - 9 and current_season.game_year
  ), points as (
    select s.id, r.country_id, sum(coalesce(ss.points, 0)) as total,
      sum(greatest(0, ss.points)) as positive
    from recent s
    join public.rider_season_summaries ss on ss.season_id = s.id
    join public.riders r on r.id = ss.rider_id
    group by s.id, r.country_id
  ), previous_rank as (
    select p.country_id, row_number() over (order by p.positive desc, p.country_id) as rank
    from points p join recent s on s.id = p.id
    where s.game_year = s.current_year - 1 and p.positive > 0
  ), history as (
    select p.country_id, s.weight,
      row_number() over (partition by p.id order by p.total desc, p.country_id) as rank
    from points p join recent s on s.id = p.id
  ), uci as (
    select h.country_id,
      sum(h.weight * greatest(0, 174 - h.rank)) / (173 * (select sum(weight) from recent)) as share
    from history h group by h.country_id
  ), teams as (
    select t.registration_country_id as country_id, sum(case
      when t.final_rank = 1 then 20
      when t.final_rank <= 3 then 12
      when t.final_rank <= 10 then 5
      else least(3, floor(sqrt(greatest(0, t.points)) / 20)::integer)
    end) as legacy
    from public.team_seasons t join public.seasons s on s.id = t.season_id
    where t.status in ('active', 'completed')
      and s.game_year <= (select current_year from recent limit 1)
    group by t.registration_country_id
  ), podiums as (
    select r.country_id, sum(greatest(1, 7 - cat.prestige_rank) *
      case result.final_rank when 1 then 4 when 2 then 2 else 1 end) as legacy
    from public.race_results result
    join public.race_editions e on e.id = result.race_edition_id
    join public.seasons s on s.id = e.season_id
    join public.race_categories cat on cat.id = e.race_category_id
    join public.race_rosters roster on roster.id = result.race_roster_id
    join public.riders r on r.id = roster.rider_id
    where result.status = 'classified' and result.final_rank between 1 and 3
      and s.game_year <= (select current_year from recent limit 1)
    group by r.country_id
  )
  select c.id, prev.name, pr.rank,
    (round(coalesce(uci.share, 0) * case when cur.game_year >= 6 then 500 else 600 end)
      + least(coalesce(t.legacy, 0), case when cur.game_year >= 6 then 150 else 180 end)
      + least(coalesce(p.legacy, 0), case when cur.game_year >= 6 then 150 else 170 end)
      + private.get_national_federation_organization_prestige(c.id, cur.game_year))::integer
  from public.countries c
  join recent cur on cur.id = p_current_season_id
  left join recent prev on prev.game_year = cur.game_year - 1
  left join previous_rank pr on pr.country_id = c.id
  left join uci on uci.country_id = c.id
  left join teams t on t.country_id = c.id
  left join podiums p on p.country_id = c.id
  where c.is_active;
$$;

revoke all on function public.get_youth_scouting_country_reputation(uuid) from public, anon, authenticated;
grant execute on function public.get_youth_scouting_country_reputation(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
