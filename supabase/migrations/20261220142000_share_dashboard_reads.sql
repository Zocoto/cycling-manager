begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Only the server can supply the authenticated fast summary's team and season.
-- Match the two original scopes: weight alerts use active contracts, the
-- featured riders additionally need an active rider and current contract dates.
-- Avoid fetching salaries, renewals and the entire history of each programme.
create or replace function public.get_dashboard_team_riders(
  p_team_id uuid, p_season_id uuid, p_weight_talents text[]
)
returns table (
  rider_id uuid, first_name text, last_name text, avatar_profile_key text, avatar_seed bigint,
  age integer, mountain integer, hills integer, flat integer, time_trial integer,
  cobbles integer, sprint integer, acceleration integer, downhill integer, endurance integer,
  resistance integer, recovery integer, breakaway integer, prologue integer,
  in_roster boolean, height_cm numeric, weight_kg numeric, weight_talents text[],
  last_weight_program_date date
)
language sql stable security invoker
set search_path = ''
as $function$
  with contracts as materialized (
    select c.rider_id, bool_or(s.game_year between first_year.game_year and last_year.game_year) as current_contract
    from public.rider_contracts c
    join public.seasons s on s.id = p_season_id and s.status = 'active'
    join public.seasons first_year on first_year.id = c.start_season_id
    join public.seasons last_year on last_year.id = c.end_season_id
    where c.team_id = p_team_id and c.status = 'active'
    group by c.rider_id
    limit 100
  )
  select r.id, r.first_name, r.last_name, r.avatar_profile_key::text, r.avatar_seed::bigint,
    rating.age::integer, rating.mountain::integer, rating.hills::integer, rating.flat::integer,
    rating.time_trial::integer, rating.cobbles::integer, rating.sprint::integer,
    rating.acceleration::integer, rating.downhill::integer, rating.endurance::integer,
    rating.resistance::integer, rating.recovery::integer, rating.breakaway::integer, rating.prologue::integer,
    c.current_contract and r.status = 'active', r.height_cm::numeric, r.weight_kg::numeric,
    case when r.baseline_weight_kg is not null then array(
      select a.ability_code from public.rider_special_abilities a
      where a.rider_id = r.id and a.ability_code = any(p_weight_talents)
    ) end,
    -- Both programmes share a rider-wide cooldown, including previous teams
    -- and seasons. A deleted calendar day falls back to the Paris civil date.
    (select max(coalesce(d.calendar_date, (e.applied_at at time zone 'Europe/Paris')::date))
     from public.rider_weight_events e
     left join public.season_days d on d.id = e.season_day_id
     where e.rider_id = r.id and e.source in ('weight_cut', 'weight_gain'))
  from contracts c
  join public.riders r on r.id = c.rider_id
  join public.rider_season_ratings rating on rating.rider_id = r.id and rating.season_id = p_season_id
  order by r.last_name, r.first_name;
$function$;
revoke all on function public.get_dashboard_team_riders(uuid,uuid,text[]) from public, anon, authenticated;
grant execute on function public.get_dashboard_team_riders(uuid,uuid,text[]) to service_role;

-- Keep the existing RPCs, privileges and business rules. Refuse to patch an
-- unexpected definition and preserve changes unrelated to these small reads.
do $migration$
declare
  body text;
  anchor text;
begin
  body := replace(pg_get_functiondef('public.get_current_dashboard_construction_context()'::regprocedure), chr(13), '');
  anchor := $a$'activeProjects', ($a$;
  if position('selectedInfrastructureCodes' in body) = 0 then
    if length(body) - length(replace(body, anchor, '')) <> length(anchor) then
      raise exception 'Unexpected construction context';
    end if;
    execute replace(body, anchor, $b$'selectedInfrastructureCodes', array(
      select selected.infrastructure_code
      from public.team_infrastructure_specializations selected
      where selected.team_id = context.team_id
    ),
    'activeProjects', ($b$);
  end if;

  -- The unique (rider_id, season_day_id) lookup answers the usual case
  -- without sorting the rider's history. Keep the prior fallback for days
  -- where training hasn't produced a condition yet.
  body := replace(pg_get_functiondef('public.get_current_dashboard_assistant_summary()'::regprocedure), chr(13), '');
  anchor := $a$    join lateral (
      select condition.form
      from public.rider_condition_states as condition
      join public.season_days as condition_day
        on condition_day.id = condition.season_day_id
      where condition.rider_id = contract.rider_id
        and condition_day.season_id = context.season_id
        and condition_day.day_number <= context.current_day_number
      order by condition_day.day_number desc, condition.updated_at desc
      limit 1
    ) as latest_condition on true
    where latest_condition.form < setting.minimum_form$a$;
  if position('today_condition.form' in body) = 0 then
    if length(body) - length(replace(body, anchor, '')) <> length(anchor) then
      raise exception 'Unexpected dashboard form alert';
    end if;
    execute replace(body, anchor, $b$    left join public.rider_condition_states as today_condition
      on today_condition.rider_id = contract.rider_id
     and today_condition.season_day_id = context.season_day_id
    where coalesce(today_condition.form, (
      select condition.form
      from public.rider_condition_states as condition
      join public.season_days as condition_day on condition_day.id = condition.season_day_id
      where condition.rider_id = contract.rider_id
        and condition_day.season_id = context.season_id
        and condition_day.day_number < context.current_day_number
      order by condition_day.day_number desc, condition.updated_at desc
      limit 1
    )) < setting.minimum_form$b$);
  end if;

  -- Fetch each visible collection's pasted cards as a single range of its
  -- (edition_id, sporting_director_id, card_number) key, not one lookup per
  -- album slot. Keep every slot in the totals and all existing claim rules.
  body := replace(pg_get_functiondef('public.get_current_cyclo_stickers_reward_objectives()'::regprocedure), chr(13), '');
  anchor := $a$  ), card_progress as materialized (
    select visible.edition_id, card.rarity, card.profile_key, card.kind, coalesce(inventory.pasted, false) as pasted
    from visible_editions as visible
    join public.cyclo_stickers_cards as card on card.edition_id = visible.edition_id
    left join public.cyclo_stickers_card_inventory as inventory
      on inventory.edition_id = card.edition_id and inventory.card_number = card.card_number
      and inventory.sporting_director_id = visible.director_id$a$;
  if position('pasted_cards as materialized' in body) = 0 then
    if length(body) - length(replace(body, anchor, '')) <> length(anchor) then
      raise exception 'Unexpected sticker objectives';
    end if;
    execute replace(body, anchor, $b$  ), pasted_cards as materialized (
    select inventory.edition_id, inventory.card_number
    from visible_editions as visible
    join public.cyclo_stickers_card_inventory as inventory
      on inventory.edition_id = visible.edition_id and inventory.sporting_director_id = visible.director_id
    where inventory.pasted
  ), card_progress as materialized (
    select visible.edition_id, card.rarity, card.profile_key, card.kind, inventory.card_number is not null as pasted
    from visible_editions as visible
    join public.cyclo_stickers_cards as card on card.edition_id = visible.edition_id
    left join pasted_cards as inventory
      on inventory.edition_id = card.edition_id and inventory.card_number = card.card_number$b$);
  end if;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
