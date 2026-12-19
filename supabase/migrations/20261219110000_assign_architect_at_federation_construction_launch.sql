begin;
set local lock_timeout = '1s';
set local statement_timeout = '8s';

create or replace function public.start_national_federation_infrastructure_project(
  p_country_code text,
  p_infrastructure_code text,
  p_priority text,
  p_staff_contract_id uuid
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
declare
  v_identity record;
  v_season public.seasons%rowtype;
  v_account public.national_federation_accounts%rowtype;
  v_target_level integer;
  v_costs numeric[];
  v_base_cost numeric(14, 2);
  v_final_cost numeric(14, 2);
  v_base_duration integer;
  v_duration_minutes integer;
  v_saved_minutes integer;
  v_current_game_day integer;
  v_start_date date;
  v_completes_at timestamptz;
  v_project_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentification requise.'; end if;
  if p_priority is null or p_priority not in ('balanced', 'cost', 'time') then
    raise exception 'La priorité du chantier est invalide.';
  end if;

  select * into v_identity from public.get_current_federation_identity(p_country_code);
  select * into v_season from public.seasons where status = 'active' limit 1;
  if v_season.id is null or v_season.game_year < 3 then
    raise exception 'Les chantiers fédéraux seront disponibles à partir de la Saison 3.';
  end if;
  if not exists (
    select 1 from public.national_federation_terms term
    where term.country_id = v_identity.country_id
      and v_season.game_year between term.start_game_year and term.end_game_year
      and term.governance_mode = 'elected'
      and term.president_director_id = v_identity.sporting_director_id
  ) then raise exception 'Seul le président élu peut lancer un chantier.'; end if;

  case p_infrastructure_code
    when 'national_detection_network' then v_costs := array[900000,1700000,2800000,4400000,6400000];
    when 'regional_academies' then v_costs := array[1000000,1900000,3100000,4700000,6800000];
    when 'national_performance_center' then v_costs := array[1400000,2500000,4000000,6000000,8500000];
    when 'federal_staff_institute' then v_costs := array[800000,1550000,2600000,4000000,5800000];
    when 'federal_medical_network' then v_costs := array[1100000,2000000,3200000,4800000,7000000];
    when 'national_technical_laboratory' then v_costs := array[1500000,2700000,4400000,6500000,9300000];
    when 'race_organization_office' then v_costs := array[900000,1800000,3000000,4600000,6600000];
    when 'federal_integration_office' then v_costs := array[1200000,2200000,3500000,5300000,7600000];
    when 'home_advantage_program' then v_costs := array[700000,1350000,2250000,3500000,5000000];
    else raise exception 'Cette infrastructure fédérale n’existe pas.';
  end case;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_identity.country_id::text || ':federation-infrastructure', 0)
  );
  if p_staff_contract_id is not null then
    -- Match the assignment lock and take the contract before settling projects.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('architect-assignment:' || p_staff_contract_id::text, 0)
    );
    perform 1
    from public.staff_contracts contract
    join public.staff_members member on member.id = contract.staff_member_id
    where contract.id = p_staff_contract_id
      and contract.team_id = v_identity.team_id
      and contract.status = 'active' and member.role = 'architect'
    for update of contract;
    if not found then raise exception 'Cet architecte n’appartient pas à votre staff actif.'; end if;
  end if;
  perform public.settle_due_national_federation_infrastructure_projects();
  select level + 1 into v_target_level
  from public.national_federation_infrastructures
  where country_id = v_identity.country_id and infrastructure_code = p_infrastructure_code;
  v_target_level := coalesce(v_target_level, 1);
  if v_target_level > 5 then raise exception 'Cette infrastructure a atteint son niveau maximal.'; end if;
  if exists (
    select 1 from public.national_federation_infrastructure_projects
    where country_id = v_identity.country_id and status = 'active'
  ) then raise exception 'Un chantier est déjà en cours dans cette fédération.'; end if;

  v_base_cost := v_costs[v_target_level];
  v_base_duration := coalesce(public.get_federation_infrastructure_base_duration_days(p_infrastructure_code, v_target_level),
    case when p_infrastructure_code = 'regional_academies' then (array[12,16,21,26,32])[v_target_level] end);
  v_final_cost := v_base_cost;
  v_duration_minutes := v_base_duration * 1440;
  if p_staff_contract_id is not null then
    if exists (
      select 1 from public.infrastructure_projects
      where architect_contract_id = p_staff_contract_id and status = 'active'
    ) or exists (
      select 1 from public.national_federation_project_architects contribution
      join public.national_federation_infrastructure_projects project on project.id = contribution.project_id
      where contribution.staff_contract_id = p_staff_contract_id and project.status = 'active'
    ) then raise exception 'Cet architecte travaille déjà sur un chantier.'; end if;

    -- Match the rates and precision of a contribution to an active project.
    v_final_cost := round(v_base_cost * case p_priority when 'cost' then .96 when 'balanced' then .98 else 1 end, 2);
    v_duration_minutes := ceil(v_duration_minutes
      * case p_priority when 'time' then .94 when 'balanced' then .97 else 1 end)::integer;
  end if;

  perform public.initialize_due_national_federation_accounts();
  select * into v_account from public.national_federation_accounts
  where country_id = v_identity.country_id and season_id = v_season.id for update;
  if v_account.id is null or v_account.balance < v_final_cost then
    raise exception 'La trésorerie fédérale est insuffisante pour ce chantier.';
  end if;
  if v_account.balance - v_final_cost < private.get_national_federation_reserved_hosting_amount(v_account.country_id, v_account.season_id) then
    raise exception 'Cette dépense entamerait le budget réservé à une candidature d’accueil.';
  end if;

  v_saved_minutes := v_base_duration * 1440 - v_duration_minutes;
  v_current_game_day := private.game_season_day_base(v_season.game_year) + v_season.current_day_number - 1;
  v_start_date := v_season.starts_on + v_season.current_day_number - 1;
  v_completes_at := greatest(now(),
    ((v_start_date + v_base_duration)::timestamp at time zone 'Europe/Paris')
      - make_interval(mins => v_saved_minutes));

  insert into public.national_federation_infrastructure_projects (
    country_id, started_season_id, infrastructure_code, target_level, priority,
    base_cost, final_cost, base_duration_days, final_duration_days, final_duration_minutes,
    starts_game_day_index, completes_game_day_index, completes_at, started_by_director_id
  ) values (
    v_identity.country_id, v_season.id, p_infrastructure_code, v_target_level, p_priority,
    v_base_cost, v_final_cost, v_base_duration, (v_duration_minutes + 1439) / 1440, v_duration_minutes,
    v_current_game_day,
    v_current_game_day + greatest(1, (v_completes_at at time zone 'Europe/Paris')::date - v_start_date),
    v_completes_at, v_identity.sporting_director_id
  ) returning id into v_project_id;

  if p_staff_contract_id is not null then
    insert into public.national_federation_project_architects (
      project_id, staff_contract_id, team_id, added_by_director_id, cost_refund, saved_days, saved_minutes
    ) values (
      v_project_id, p_staff_contract_id, v_identity.team_id, v_identity.sporting_director_id,
      v_base_cost - v_final_cost, v_saved_minutes / 1440, v_saved_minutes
    );
  end if;

  update public.national_federation_accounts
  set balance = balance - v_final_cost, updated_at = now() where id = v_account.id;
  insert into public.national_federation_transactions (
    account_id, day_number, amount, category, description, source_reference, metadata
  ) values (
    v_account.id, v_season.current_day_number, -v_final_cost, 'infrastructure',
    'Lancement du chantier ' || p_infrastructure_code || ' niveau ' || v_target_level::text,
    'federation-infrastructure:' || v_project_id::text || ':launch',
    jsonb_build_object('infrastructureCode', p_infrastructure_code, 'targetLevel', v_target_level,
      'priority', p_priority, 'baseCost', v_base_cost, 'staffContractId', p_staff_contract_id,
      'savedAmount', v_base_cost - v_final_cost, 'savedMinutes', v_saved_minutes)
  );
  insert into public.national_federation_journal_entries (
    country_id, season_id, day_number, category, title, detail, source_reference
  ) values (
    v_identity.country_id, v_season.id, v_season.current_day_number,
    'infrastructure', 'Chantier fédéral lancé',
    p_infrastructure_code || ' · niveau ' || v_target_level::text || ' · ' || concat_ws(' ',
      nullif(v_duration_minutes / 1440, 0) || ' j',
      nullif(v_duration_minutes % 1440 / 60, 0) || ' h',
      nullif(v_duration_minutes % 60, 0) || ' min'
    ) || '.',
    'federation-infrastructure:' || v_project_id::text || ':journal'
  );
  return v_project_id;
end;
$$;

create or replace function public.start_national_federation_infrastructure_project(
  p_country_code text,
  p_infrastructure_code text,
  p_priority text
)
returns uuid
language sql
volatile
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
  select public.start_national_federation_infrastructure_project(p_country_code, p_infrastructure_code, p_priority, null::uuid);
$$;

revoke all on function public.start_national_federation_infrastructure_project(text, text, text, uuid)
  from public, anon;
grant execute on function public.start_national_federation_infrastructure_project(text, text, text, uuid)
  to authenticated, service_role;

-- Architect expiry can reclaim a discount only from the unreserved balance.
-- Keep the existing partial-debit path and ledger semantics.
do $migration$
declare
  v_source text := pg_catalog.pg_get_functiondef('public.apply_federation_architect_savings(uuid,boolean,uuid,boolean)'::regprocedure);
  v_guard constant text := 'v_account.balance < -v_requested_change';
  v_partial constant text := 'greatest(0, v_account.balance);';
  v_spendable constant text := 'greatest(0, v_account.balance - private.get_national_federation_reserved_hosting_amount(v_account.country_id, v_account.season_id))';
begin
  if length(v_source) - length(replace(v_source, v_guard, '')) <> length(v_guard)
    or length(v_source) - length(replace(v_source, v_partial, '')) <> length(v_partial) then
    raise exception 'Unexpected federal architect recalculation definition';
  end if;
  execute replace(replace(v_source, v_guard, v_spendable || ' < -v_requested_change'), v_partial, v_spendable || ';');
end;
$migration$;

notify pgrst, 'reload schema';
commit;
