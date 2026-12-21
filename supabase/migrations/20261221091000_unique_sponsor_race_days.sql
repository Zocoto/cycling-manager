begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';
set local application_name = 'sponsor-race-days-s7';

-- No backfill. Each scheduled stage occupies its season day, including both
-- time slots, but a cancelled stage or a rest day does not occupy a date.
create function private.sponsor_race_days(p_season_id uuid, p_edition_id uuid)
returns uuid[] language sql stable set search_path = '' as $$
  select array(
    select distinct s.season_day_id
    from public.race_editions e join public.stages s on s.race_edition_id = e.id
    where e.id = p_edition_id and e.season_id = p_season_id and e.status <> 'cancelled'
      and s.status <> 'cancelled' and s.season_day_id is not null
    order by s.season_day_id
  );
$$;

-- Select the same contract as secondary_sponsor_primary_source. A continuing
-- contract still points at last year's offer while its next plan is pending.
-- Include restorable ambition variants so switching back cannot cause a clash.
-- NULL means "wait for the principal", {} means a complete, undated plan.
create function private.principal_sponsor_race_days(p_team_id uuid, p_season_id uuid)
returns uuid[] language sql stable set search_path = '' as $$
  with principal as (
    select c.id, c.sponsor_offer_id
    from public.team_sponsor_contracts c
    join public.seasons first_season on first_season.id = c.start_season_id
    left join public.seasons last_season on last_season.id = c.end_season_id
    join public.seasons target on target.id = p_season_id
    where c.team_id = p_team_id and c.role = 'principal' and c.status in ('planned','active')
      and target.game_year between first_season.game_year
        and coalesce(last_season.game_year, first_season.game_year + c.contract_duration_seasons - 1)
    order by first_season.game_year desc, (c.status='planned') desc, c.id limit 1
  ), chosen as (
    select o.id from principal c join public.sponsor_offers o
      on (o.id = c.sponsor_offer_id or o.continuing_contract_id = c.id)
    where o.season_id = p_season_id and o.status = 'accepted'
    order by (o.continuing_contract_id is not null) desc, o.id limit 1
  ), current_goals as (
    select o.target_details d from public.sponsor_objectives o join chosen on chosen.id = o.sponsor_offer_id
    where o.season_id = p_season_id
  ), goals as (
    select d from current_goals
    union all
    select item->'target_details'
    from private.sponsor_objective_ambition_plans a join chosen on chosen.id = a.sponsor_offer_id
    cross join lateral jsonb_array_elements(a.objectives) item
  ), editions as (
    select distinct nullif(d->>'raceEditionId','')::uuid id from goals where d->>'kind' = 'race_result'
  )
  select case when (select count(*) from current_goals) = 10 then array(
    select distinct day_id from editions e
    cross join lateral unnest(private.sponsor_race_days(p_season_id, e.id)) day_id
    order by day_id
  ) end;
$$;

-- The three alternatives may share days with one another. Only one can be
-- signed, so validate the principal plus one proposal at a time.
create function private.assert_secondary_sponsor_race_days(p_team_id uuid, p_season_id uuid, p_edition_ids uuid[])
returns void language plpgsql stable set search_path = '' as $$
declare
  occupied uuid[];
  race_days uuid[];
  edition_id uuid;
begin
  if not exists (select 1 from public.seasons where id=p_season_id and game_year>=7) then return; end if;
  occupied := private.principal_sponsor_race_days(p_team_id, p_season_id);
  if occupied is null then
    raise exception 'Les objectifs du sponsor principal ne sont pas encore disponibles.';
  end if;
  foreach edition_id in array p_edition_ids loop
    race_days := private.sponsor_race_days(p_season_id, edition_id);
    if cardinality(race_days) = 0 or race_days && occupied then
      raise exception 'Les objectifs sponsor doivent porter sur des jours de course distincts.';
    end if;
    occupied := occupied || race_days;
  end loop;
end;
$$;

revoke all on function private.sponsor_race_days(uuid,uuid),
  private.principal_sponsor_race_days(uuid,uuid),
  private.assert_secondary_sponsor_race_days(uuid,uuid,uuid[]) from public,anon,authenticated,service_role;

-- Preserve the existing grants and all budget, eligibility, archival and
-- satisfaction rules. Refuse to patch a definition changed in parallel.
do $install$
declare
  definition text;
begin
  if exists (
    select 1 from (values
      ('private.consistent_sponsor_objective_portfolio(jsonb,text,jsonb)'::regprocedure,'61f1e493f656819b03976a1315d45727'),
      ('private.normalize_new_annual_sponsor_portfolio(uuid,uuid)'::regprocedure,'08878132b3911ca39f76ee6248daff52'),
      ('public.get_secondary_sponsor_offer_context(uuid,uuid)'::regprocedure,'b7256cc1c84616a377a142ef702068e8'),
      ('public.replace_secondary_sponsor_offers(uuid,uuid,uuid,jsonb,integer)'::regprocedure,'62c71eb119c3765c2c9bfbe55fcf0147'),
      ('public.sign_secondary_sponsor_offer(uuid)'::regprocedure,'f20b4908c50af10cdabe2e95f4f3fd19')
    ) expected(fn, digest) join pg_proc p on p.oid = expected.fn
    where md5(replace(p.prosrc, chr(13), '')) <> expected.digest
  ) then raise exception 'Unexpected sponsor function definition, review before applying.'; end if;

  -- Keep the most valuable compatible goals first. A date clash uses the
  -- same undated fallback and 100-point reallocation as duplicate goals.
  definition := replace(pg_get_functiondef('private.consistent_sponsor_objective_portfolio(jsonb,text,jsonb)'::regprocedure),chr(13),'');
  definition := replace(definition, '  normalized jsonb :=', $code$
  occupied text[] := array(select jsonb_array_elements_text(categories->'_reservedDays'));
  race_days text[];
  normalized jsonb :=$code$);
  definition := replace(definition, '    if not exists(select 1 from jsonb_array_elements(selected) s', $code$
    race_days := '{}';
    if categories ? '_daysByRace' and entry.row->'target_details'->>'kind' = 'race_result' then
      race_days := array(select jsonb_array_elements_text(
        categories->'_daysByRace'->(entry.row->'target_details'->>'raceId')));
      if cardinality(race_days) = 0 or race_days && occupied then continue; end if;
    end if;
    if not exists(select 1 from jsonb_array_elements(selected) s$code$);
  definition := replace(definition, '      selected := selected||jsonb_build_array(entry.row);', $code$
      occupied := occupied || race_days;
      selected := selected||jsonb_build_array(entry.row);$code$);
  execute definition;

  -- The enclosing renewal function invokes this only on a previously empty
  -- offer. It builds race_result_objectives links after this normalization.
  definition := replace(pg_get_functiondef('private.normalize_new_annual_sponsor_portfolio(uuid,uuid)'::regprocedure),chr(13),'');
  definition := replace(definition, '  corrected := private.consistent_sponsor_objective_portfolio(rows,country,categories);', $code$
  if exists(select 1 from public.seasons where id=p_target_season_id and game_year>=7) then
    categories := categories || jsonb_build_object(
      '_daysByRace', coalesce((
        select jsonb_object_agg(o->'target_details'->>'raceId',
          private.sponsor_race_days(p_target_season_id, nullif(o->'target_details'->>'raceEditionId','')::uuid))
        from jsonb_array_elements(rows) o
        where o->'target_details'->>'kind'='race_result' and o->'target_details'->>'raceId' is not null
      ), '{}'::jsonb),
      '_reservedDays', array(
        select distinct day_id
        from public.sponsor_offers main
        join public.team_sponsor_contracts c on c.id=main.continuing_contract_id
        join public.secondary_sponsor_offers so on so.team_id=c.team_id
          and so.target_season_id=p_target_season_id and so.status in ('open','accepted')
        join public.secondary_sponsor_objectives goal on goal.offer_id=so.id
        cross join lateral unnest(private.sponsor_race_days(p_target_season_id, goal.race_edition_id)) day_id
        where main.id=p_offer_id and goal.race_edition_id is not null
      )
    );
  end if;
  corrected := private.consistent_sponsor_objective_portfolio(rows,country,categories);$code$);
  execute definition;

  definition := replace(pg_get_functiondef('public.get_secondary_sponsor_offer_context(uuid,uuid)'::regprocedure),chr(13),'');
  definition := replace(definition, '  ) from counts;', $code$
  ) || case when exists(select 1 from public.seasons where id=p_target_season_id and game_year>=7)
    then jsonb_build_object('principal_race_day_ids', private.principal_sponsor_race_days(p_team_id,p_target_season_id))
    else '{}'::jsonb end from counts;$code$);
  execute definition;

  definition := replace(pg_get_functiondef('public.replace_secondary_sponsor_offers(uuid,uuid,uuid,jsonb,integer)'::regprocedure),chr(13),'');
  definition := replace(definition, '  if v_changed then', $code$
  if v_changed and exists(select 1 from public.seasons where id=p_target_season_id and game_year>=7) then
    perform private.assert_secondary_sponsor_race_days(p_team_id,p_target_season_id,array(
      select (goal->>'race_edition_id')::uuid from jsonb_array_elements(proposal->'objectives') goal
      where coalesce(goal->>'objective_kind','race_result')='race_result'
    )) from jsonb_array_elements(p_offers) proposal;
  end if;
  if v_changed then$code$);
  execute definition;

  definition := replace(pg_get_functiondef('public.sign_secondary_sponsor_offer(uuid)'::regprocedure),chr(13),'');
  definition := replace(definition, '  return private.sign_secondary_sponsor_offer_budgeted(p_offer_id);', $code$
  perform private.assert_secondary_sponsor_race_days(o.team_id,o.target_season_id,array(
    select goal.race_edition_id from public.secondary_sponsor_objectives goal
    where goal.offer_id=o.id and goal.race_edition_id is not null
  )) from public.secondary_sponsor_offers o join public.seasons s on s.id=o.target_season_id
    where o.id=p_offer_id and s.game_year>=7;
  return private.sign_secondary_sponsor_offer_budgeted(p_offer_id);$code$);
  execute definition;
end;
$install$;
notify pgrst,'reload schema';
commit;
