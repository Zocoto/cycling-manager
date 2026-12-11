begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

create function public.start_current_team_equipment_rnd_with_investment(
  p_equipment_item_id uuid,
  p_engineer_contract_id uuid,
  p_prototype_name text,
  p_research_focus text,
  p_research_investment integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_investments constant integer[] := array[0, 25000, 50000, 75000, 100000];
  v_bonuses constant integer[] := array[0, 6, 10, 13, 15];
  v_tier integer := array_position(v_investments, p_research_investment);
  v_project_id uuid;
  v_base_success integer;
  v_team_season_id uuid;
  v_item_name text;
  v_season_day_id uuid;
  v_day_number integer;
begin
  if v_tier is null then
    raise exception 'Montant d’investissement R&D invalide.';
  end if;

  -- The existing launcher checks ownership, locks the team's season and
  -- engineer, reserves inventory and stores the staff-adjusted success rate.
  v_project_id := public.start_current_team_equipment_rnd(
    p_equipment_item_id, p_engineer_contract_id, p_prototype_name, p_research_focus
  );
  if p_research_investment = 0 then
    return v_project_id;
  end if;

  select project.success_rate, project.started_team_season_id, item.name
    into strict v_base_success, v_team_season_id, v_item_name
  from public.equipment_rnd_projects as project
  join public.equipment_catalog_items as item on item.id = project.input_equipment_item_id
  where project.id = v_project_id;

  -- The first tier that reaches the ceiling is valid. Every higher tier
  -- would charge more for the same probability.
  if v_base_success + v_bonuses[v_tier - 1] >= 95 then
    raise exception 'Ce montant dépasse le financement utile pour ce projet.';
  end if;

  update public.team_seasons as team_season
  set cash_balance = team_season.cash_balance - p_research_investment
  from public.seasons as season
  join public.season_days as day
    on day.season_id = season.id and day.day_number = season.current_day_number
  where team_season.id = v_team_season_id
    and season.id = team_season.season_id and season.status = 'active'
    and team_season.cash_balance >= p_research_investment
  returning day.id, day.day_number into v_season_day_id, v_day_number;
  if not found then
    raise exception 'Trésorerie insuffisante pour cet investissement R&D.';
  end if;

  insert into public.team_finance_transactions (
    team_season_id, season_day_id, day_number, amount, category, status,
    description, source_reference, posted_at
  ) values (
    v_team_season_id, v_season_day_id, v_day_number, -p_research_investment,
    'equipment', 'posted', 'Investissement R&D · ' || v_item_name,
    'equipment-rnd:' || v_project_id::text, now()
  );

  update public.equipment_rnd_projects
  set success_rate = least(95, v_base_success + v_bonuses[v_tier]),
      research_cost = p_research_investment
  where id = v_project_id;

  return v_project_id;
end;
$$;

revoke all on function public.start_current_team_equipment_rnd_with_investment(uuid, uuid, text, text, integer)
  from public, anon;
grant execute on function public.start_current_team_equipment_rnd_with_investment(uuid, uuid, text, text, integer)
  to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
