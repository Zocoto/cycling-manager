begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- A category belongs to its edition. A promotion or retirement for next year
-- must never reprice (or erase) this year's result.
create or replace function private.federation_race_economics_applies(
  p_competition_type text, p_grand_tour boolean, p_monument boolean, p_category_id uuid
) returns boolean
language sql stable set search_path = '' as $$
  select p_competition_type = 'standard' and not p_grand_tour and not p_monument
    and exists (
      select 1 from public.race_categories as category
      where category.id = p_category_id and category.code in ('regional', 'national', 'continental')
    );
$$;
revoke all on function private.federation_race_economics_applies(text,boolean,boolean,uuid)
  from public, anon, authenticated;

create or replace function public.get_federation_race_economics(
  p_country_id uuid, p_season_id uuid
) returns table(
  race_id uuid, race_edition_id uuid, category_code text, stage_count integer,
  starter_count integer, country_count integer, starter_target integer, country_target integer,
  office_level integer, maintenance_cost integer, gross_revenue integer, net_return integer,
  is_completed boolean, first_edition_included boolean, is_preview boolean
)
language sql stable security definer set search_path = '' as $$
  with eligible as materialized (
    select race.id as race_id, edition.id as race_edition_id, category.code as category_code,
      edition.status = 'completed' as finished, season.game_year < 7 as is_preview,
      exists (
        select 1 from public.national_federation_race_projects as project
        where project.race_id = race.id and project.activation_game_year = season.game_year
      ) as first_edition_included
    from public.race_editions as edition
    join public.seasons as season on season.id = edition.season_id
    join public.races as race on race.id = edition.race_id
    join public.race_categories as category on category.id = edition.race_category_id
    where race.country_id = p_country_id and edition.season_id = p_season_id
      and edition.status <> 'cancelled'
      and private.federation_race_economics_applies(
        race.competition_type, race.is_grand_tour, race.is_monument, edition.race_category_id
      )
  ), planned as (
    select eligible.*, stages.stage_count,
      eligible.finished and stages.stage_count > 0 and stages.all_finished as is_completed,
      starters.starter_count, starters.country_count, targets.starter_target, targets.country_target,
      office.office_level, office.race_revenue_bonus_percentage,
      price.annual_maintenance_cost as per_stage,
      (price.annual_maintenance_cost * stages.stage_count)::integer as full_cost
    from eligible
    join (values ('regional', 18, 4), ('national', 80, 10), ('continental', 120, 16))
      as targets(code, starter_target, country_target) on targets.code = eligible.category_code
    cross join public.get_national_federation_race_organization_effects(p_country_id) as office
    -- Same per-stage tariff as the presidential quote, also for historical tours.
    cross join lateral private.federation_race_quote(eligible.category_code, 1, '{}'::jsonb) as price
    cross join lateral (
      select count(*)::integer as stage_count, bool_and(stage.status = 'completed') as all_finished
      from public.stages as stage
      where stage.race_edition_id = eligible.race_edition_id and stage.status <> 'cancelled'
    ) as stages
    cross join lateral (
      -- Only the actual starting field. A DNF counts, a DNS never does.
      select count(distinct roster.rider_id)::integer as starter_count,
        count(distinct team.registration_country_id)::integer as country_count
      from public.stages as first_stage
      join public.stage_results as result on result.stage_id = first_stage.id
        and result.status <> 'did_not_start'
      join public.race_rosters as roster on roster.id = result.race_roster_id
      join public.race_registrations as registration on registration.id = roster.race_registration_id
        and registration.race_edition_id = eligible.race_edition_id
        and registration.detection_team_number is null
      join public.team_seasons as team on team.id = registration.team_season_id
        and team.season_id = p_season_id
      where first_stage.race_edition_id = eligible.race_edition_id
        and first_stage.stage_number = 1 and first_stage.status = 'completed'
    ) as starters
  ), priced as (
    select planned.*,
      case when planned.first_edition_included then 0 else planned.full_cost end as maintenance_cost,
      -- Cap the surplus, not the recovery of actual stage costs. Round only once.
      case when planned.is_completed then least(
        planned.full_cost + 1.5 * planned.per_stage,
        round(planned.full_cost * (
            0.7 * least(1.4, planned.starter_count::numeric / planned.starter_target)
          + 0.3 * least(1.4, planned.country_count::numeric / planned.country_target)
        ) * (1 + planned.race_revenue_bonus_percentage / 100) / 1000) * 1000
      )::integer end as gross_revenue
    from planned
  )
  select priced.race_id, priced.race_edition_id, priced.category_code, priced.stage_count,
    priced.starter_count, priced.country_count, priced.starter_target, priced.country_target,
    priced.office_level, priced.maintenance_cost, priced.gross_revenue,
    priced.gross_revenue - priced.maintenance_cost, priced.is_completed,
    priced.first_edition_included, priced.is_preview
  from priced;
$$;
revoke all on function public.get_federation_race_economics(uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_federation_race_economics(uuid,uuid) to service_role;

-- Settle once at J1 of S+1. Keep these movements outside opening_balance and
-- raceRevenue, which are used to compute solidarity and reconcile Nations Cup grants.
create or replace function private.settle_federation_race_economics(p_account_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_account public.national_federation_accounts%rowtype;
  v_source_season_id uuid;
  v_opening_id uuid;
  v_race record;
  v_available numeric;
  v_amount numeric;
  v_total numeric := 0;
  v_count integer := 0;
  v_starters integer := 0;
begin
  select * into strict v_account from public.national_federation_accounts
  where id = p_account_id for update;
  if v_account.source_game_year < 7 then return; end if;
  select id into v_source_season_id from public.seasons where game_year = v_account.source_game_year;
  if not found then return; end if;
  select id into v_opening_id from public.national_federation_transactions
  where account_id = p_account_id and category = 'opening_grant' and not (metadata ? 'managedRaceNet');
  if not found then return; end if;

  -- The carryover belongs to the previous budget and is never pledged here.
  v_available := greatest(0, least(
    v_account.opening_balance,
    v_account.balance - private.get_national_federation_reserved_hosting_amount(
      v_account.country_id, v_account.season_id
    )
  ));
  for v_race in
    select result.*, edition.display_name
    from public.get_federation_race_economics(v_account.country_id, v_source_season_id) as result
    join public.race_editions as edition on edition.id = result.race_edition_id
    where result.is_completed and not result.is_preview
    order by result.net_return desc, result.race_edition_id
  loop
    -- Collect surpluses first. A shortfall never cancels a future edition,
    -- empties a reserved budget or creates a negative balance.
    v_count := v_count + 1;
    v_starters := v_starters + v_race.starter_count;
    v_amount := greatest(v_race.net_return, -(v_available + v_total));
    if v_amount = 0 then continue; end if;
    insert into public.national_federation_transactions (
      account_id, day_number, amount, category, description, source_reference, metadata
    ) values (
      p_account_id, 1, v_amount,
      case when v_amount > 0 then 'race_revenue' else 'race_maintenance' end,
      'Bilan S' || v_account.source_game_year || ' · ' || v_race.display_name
        || case when v_amount <> v_race.net_return then ' · prélèvement plafonné' else '' end,
      'federation-race-economics:' || v_race.race_edition_id,
      to_jsonb(v_race) || jsonb_build_object('settled', v_amount)
    ) on conflict (source_reference) do nothing;
    if found then v_total := v_total + v_amount; end if;
  end loop;

  if v_total <> 0 then
    update public.national_federation_accounts set balance = balance + v_total, updated_at = now()
    where id = p_account_id;
  end if;
  update public.national_federation_transactions
  set metadata = metadata || jsonb_build_object(
    'managedRaceNet', v_total, 'managedRaceCount', v_count, 'managedRaceStarters', v_starters
  )
  where id = v_opening_id;
end;
$$;
revoke all on function private.settle_federation_race_economics(uuid)
  from public, anon, authenticated, service_role;

-- Preserve the existing grant for other races. Remove managed editions from
-- BOTH the legacy day and roster aggregates, including the Office bonus.
do $patch$
declare
  v_target regprocedure;
  v_definition text;
  v_anchor text;
  v_condition text;
  v_source_season text;
begin
  foreach v_target in array array[
    'public.initialize_due_national_federation_accounts()'::regprocedure,
    'public.credit_federation_office_race_revenue_bonus()'::regprocedure
  ] loop
    v_definition := replace(pg_get_functiondef(v_target), chr(13), '');
    v_anchor := 'and race.status = ''active'';';
    if cardinality(string_to_array(v_definition, v_anchor)) <> 3 then
      raise exception 'Unexpected legacy federation race aggregates in %', v_target;
    end if;
    v_condition := case when v_target = 'public.initialize_due_national_federation_accounts()'::regprocedure
      then 'v_season.game_year < 8' else 'new.source_game_year < 7' end;
    v_source_season := case when v_target = 'public.initialize_due_national_federation_accounts()'::regprocedure
      then 'v_previous_season_id' else 'v_source_season_id' end;
    -- S6 is still paid by both legacy aggregates. The S7 activation trigger
    -- can have discontinued a race just before the S7 account is opened.
    v_definition := replace(v_definition, v_anchor, $new$and (race.status = 'active' or (
          race.status = 'discontinued' and exists (
            select 1 from public.national_federation_race_changes as withdrawal
            where withdrawal.race_id = race.id and withdrawal.season_id = $new$ || v_source_season || $new$
              and withdrawal.target_game_year = 7 and withdrawal.status = 'approved'
              and withdrawal.action = 'retire'
          )
        ))
        and ($new$ || v_condition || $new$ or not private.federation_race_economics_applies(
          race.competition_type, race.is_grand_tour, race.is_monument, edition.race_category_id
        ));$new$);
    if v_target = 'public.initialize_due_national_federation_accounts()'::regprocedure then
      v_anchor := 'v_inserted := v_inserted + 1;';
      if cardinality(string_to_array(v_definition, v_anchor)) <> 2 then
        raise exception 'Unexpected federation opening sequence';
      end if;
      v_definition := replace(v_definition, v_anchor, $new$if v_season.game_year >= 8 then
      perform private.settle_federation_race_economics(v_account_id);
    end if;
    $new$ || v_anchor);
    end if;
    execute v_definition;
  end loop;

  -- The old job charges in advance and may cancel a project for lack of
  -- funds. Do neither from S7 onward, including projects launched before S7.
  v_definition := pg_get_functiondef('public.settle_due_national_federation_race_maintenance()'::regprocedure);
  v_anchor := 'if v_season.id is null then return jsonb_build_object(''paid'', 0, ''cancelled'', 0);';
  if cardinality(string_to_array(v_definition, v_anchor)) <> 2 then
    raise exception 'Unexpected federation maintenance preflight';
  end if;
  execute replace(v_definition, v_anchor,
    'if v_season.id is null or v_season.game_year >= 7 then return jsonb_build_object(''paid'', 0, ''cancelled'', 0);');
end;
$patch$;

notify pgrst, 'reload schema';
commit;
