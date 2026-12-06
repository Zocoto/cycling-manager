begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';
set local application_name = 's7-season-clock-foundation';

-- Retain all pre-S7 ordinals. With a zero-based game-day index, S7 J35
-- is 230 and S8 J1 is 231. Functions that used a one-based ordinal keep it.
create function private.game_season_day_count(p_game_year integer)
returns integer language sql immutable strict parallel safe set search_path = '' as $$
  select case when p_game_year < 7 then 28 else 35 end;
$$;

create function private.game_season_day_base(p_game_year integer)
returns integer language sql immutable strict parallel safe set search_path = '' as $$
  select 28 * p_game_year + 7 * greatest(0, p_game_year - 7);
$$;

create function private.game_year_from_day_index(p_game_day_index integer)
returns integer language sql immutable strict parallel safe set search_path = '' as $$
  select case when p_game_day_index < 196 then floor(p_game_day_index::numeric / 28)::integer
    else 7 + (p_game_day_index - 196) / 35 end;
$$;

create function private.game_season_day_count(p_season_id uuid)
returns integer language sql stable strict set search_path = '' as $$
  select private.game_season_day_count(season.game_year)
  from public.seasons season where season.id = p_season_id;
$$;

create function private.game_season_calendar_complete(p_season_id uuid)
returns boolean language sql stable strict set search_path = '' as $$
  select coalesce((
    select count(*) = private.game_season_day_count(season.game_year)
      and min(day.day_number) = 1
      and max(day.day_number) = private.game_season_day_count(season.game_year)
      and bool_and(day.calendar_date = season.starts_on + (day.day_number - 1))
      and season.ends_on = season.starts_on + private.game_season_day_count(season.game_year) - 1
    from public.seasons season join public.season_days day on day.season_id = season.id
    where season.id = p_season_id
    group by season.id, season.game_year, season.starts_on, season.ends_on
  ), false);
$$;

revoke all on function private.game_season_day_count(integer), private.game_season_day_count(uuid),
  private.game_season_day_base(integer), private.game_year_from_day_index(integer),
  private.game_season_calendar_complete(uuid) from public, anon, authenticated, service_role;

-- The activation transaction updates the pre-existing planned S7 and S8
-- rows after the whole 35-day feature has been installed. NOT VALID avoids
-- scanning unrelated historic seasons and still guards every new write.
alter table public.seasons
  drop constraint seasons_duration_28_days,
  drop constraint seasons_current_day_allowed,
  add constraint seasons_duration_by_game_year check (
    ends_on = starts_on + private.game_season_day_count(game_year) - 1
  ) not valid,
  add constraint seasons_current_day_allowed check (
    current_day_number is null
    or current_day_number between 1 and private.game_season_day_count(game_year)
  ) not valid;

-- Constraints execute as the writer, including direct service-role writes
-- used by existing lifecycle tools. These pure functions disclose no data.
grant execute on function private.game_season_day_count(integer) to service_role;

-- Other tables keep their existing shape and scoped entry points. Their
-- day-number CHECKs are storage ceilings, not authority to book in S1–S6.
-- Expand only listed date columns or the training's "next season J1" sentinel.
do $bounds$
declare
  v_patch record;
  v_definition text;
  v_replacement text;
begin
  for v_patch in select * from (values
    ('alpha_bot_managers', 'alpha_bot_managers_automation_scope_check', 28),
    ('daily_reward_active_effects', 'daily_reward_active_effects_day_range', 28),
    ('development_race_editions', 'development_race_editions_days_valid', 28),
    ('development_race_stages', 'development_race_stages_day_range', 28),
    ('fan_club_shop_sales', 'fan_club_shop_sales_day_number_check', 28),
    ('fan_club_wholesale_prices', 'fan_club_wholesale_prices_day_number_check', 28),
    ('infrastructure_projects', 'infrastructure_projects_start_day_range', 28),
    ('international_nation_qualification_snapshots', 'international_nation_qualification_day_valid', 28),
    ('media_center_articles', 'media_center_articles_day_number_check', 28),
    ('national_federation_journal_entries', 'national_federation_journal_day_valid', 28),
    ('national_federation_selection_slots', 'national_federation_selection_slots_day_valid', 28),
    ('national_federation_transactions', 'national_federation_transactions_day_valid', 28),
    ('nations_cup_federation_settlements', 'nations_cup_federation_settlements_settled_day_number_check', 28),
    ('rider_contracts', 'rider_contracts_joined_day_range', 28),
    ('rider_contracts', 'rider_contracts_left_day_range', 28),
    ('rider_form_camps', 'rider_form_camps_day_range', 28),
    ('rider_form_camps', 'rider_form_camps_interruption_consistent', 28),
    ('rider_naturalization_country_progress', 'rider_naturalization_progress_active_day_range', 28),
    ('rider_naturalizations', 'rider_naturalizations_day_range', 28),
    ('rider_training_plan_versions', 'rider_training_plans_day_range', 29),
    ('season_days', 'season_days_number_allowed', 28),
    ('sponsor_objectives', 'sponsor_objectives_evaluation_day_valid', 28),
    ('staff_academy_trainings', 'staff_academy_trainings_start_day_range', 28),
    ('staff_contracts', 'staff_contracts_termination_day_range', 28),
    ('staff_naturalizations', 'staff_naturalizations_day_range', 28),
    ('stage_reconnaissances', 'stage_reconnaissances_day_range', 28),
    ('stage_reconnaissances', 'stage_reconnaissances_interruption_consistent', 28),
    ('team_finance_transactions', 'team_finance_transactions_day_range', 28),
    ('team_seasons', 'team_seasons_finance_start_day_allowed', 28),
    ('team_training_setting_versions', 'team_training_settings_day_range', 29),
    ('teams', 'teams_inactivated_day_range', 28),
    ('youth_academy_riders', 'youth_academy_naturalization_progress_shape', 28),
    ('youth_academy_riders', 'youth_academy_riders_automatic_period_shape', 28),
    ('youth_academy_riders', 'youth_academy_riders_join_day_range', 28),
    ('youth_academy_riders', 'youth_academy_riders_pending_training_mode_consistent', 29),
    ('youth_academy_training_attempts', 'youth_academy_training_attempts_day_range', 28),
    ('youth_academy_training_sessions', 'youth_academy_training_sessions_day_range', 28),
    ('youth_scouting_missions', 'youth_scouting_missions_complete_day_range', 28),
    ('youth_scouting_missions', 'youth_scouting_missions_start_day_range', 28)
  ) as patches(table_name, constraint_name, old_limit)
  loop
    select pg_catalog.pg_get_constraintdef(oid) into v_definition
    from pg_catalog.pg_constraint
    where conrelid = pg_catalog.to_regclass(format('public.%I', v_patch.table_name))
      and conname = v_patch.constraint_name and contype = 'c';
    v_replacement := regexp_replace(
      v_definition, format(E'\\m%s\\M', v_patch.old_limit),
      (v_patch.old_limit + 7)::text, 'g'
    );
    if v_replacement is null or v_replacement = v_definition then
      raise exception 'Unexpected season day ceiling on %.%', v_patch.table_name, v_patch.constraint_name;
    end if;
    execute format('alter table public.%I drop constraint %I, add constraint %I %s not valid',
      v_patch.table_name, v_patch.constraint_name, v_patch.constraint_name,
      regexp_replace(v_replacement, ' NOT VALID$', ''));
  end loop;
end;
$bounds$;

-- Invoked explicitly by the final calendar activation and never by a user
-- request or cron. Never retime a season that has already started. S7 keeps
-- its existing date and day IDs; later seasons may be shifted only when
-- they are plain contract-season placeholders, with no scheduled events.
create function private.align_35_day_planned_seasons()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_origin date;
  v_season public.seasons%rowtype;
  v_start date;
  v_length integer;
  v_aligned integer := 0;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('cycling-manager:season-rollover', 0)
  ) then raise exception 'Wait for the current rollover before aligning future dates.'; end if;

  select ends_on + 1 into v_origin from public.seasons where game_year = 6;
  if v_origin is null or not exists (
    select 1 from public.seasons where game_year = 7 and status = 'planned'
  ) or exists (
    select 1 from public.seasons where game_year >= 7 and status <> 'planned'
  ) then
    raise exception 'Future-only S7 activation; expected a planned S7 following S6.';
  end if;

  for v_season in select * from public.seasons where game_year >= 7 order by game_year for update loop
    v_start := v_origin + (private.game_season_day_base(v_season.game_year) - private.game_season_day_base(7));
    v_length := private.game_season_day_count(v_season.game_year);
    if v_season.starts_on <> v_start and (
      exists (select 1 from public.season_days day where day.season_id = v_season.id)
      or exists (select 1 from public.race_editions edition where edition.season_id = v_season.id)
      or exists (select 1 from public.development_race_editions edition where edition.season_id = v_season.id)
      or exists (select 1 from public.season_draft_editions edition where edition.game_year = v_season.game_year)
    ) then
      raise exception 'Existing events require a reviewed date shift in season %.', v_season.game_year;
    end if;

    update public.seasons set starts_on = v_start, ends_on = v_start + v_length - 1
    where id = v_season.id
      and (starts_on, ends_on) is distinct from (v_start, v_start + v_length - 1);
    if found then v_aligned := v_aligned + 1; end if;

    if v_season.game_year = 7 or exists (
      select 1 from public.season_days day where day.season_id = v_season.id
    ) then
      insert into public.season_days (season_id, day_number, calendar_date, label)
      select v_season.id, day_number, v_start + day_number - 1, 'Jour ' || day_number
      from generate_series(1, v_length) day_number
      on conflict (season_id, day_number) do nothing;
      if not private.game_season_calendar_complete(v_season.id) then
        raise exception 'Existing season dates do not align in S%.', v_season.game_year;
      end if;
    end if;
  end loop;
  return v_aligned;
end;
$$;
revoke all on function private.align_35_day_planned_seasons() from public, anon, authenticated, service_role;

-- Only the reviewed functions and exact source expressions are changed.
-- Assert every occurrence so drift never silently changes gameplay.
do $clock_patches$
declare
  v_patch record;
  v_definition text;
  v_found integer;
begin
  for v_patch in select * from (values
    ('private.capture_career_shop_day(uuid,integer)', 's.game_year*28', 'private.game_season_day_base(s.game_year)', 1),
    ('private.restock_fan_club_shop(uuid,integer)', 'v_context.game_year*28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.apply_current_team_nutrition_plan(jsonb,jsonb)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.apply_federation_architect_savings(uuid,boolean,uuid,boolean)', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.apply_federation_architect_savings(uuid,boolean,uuid,boolean)', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.apply_supplement_weight_risk()', 'v_game_year * 28', 'private.game_season_day_base(v_game_year)', 1),
    ('public.choose_current_team_infrastructure_specialization(text,text)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.choose_national_federation_infrastructure_specialization(text,text,text)', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.claim_current_daily_reward(text)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.get_current_fan_club_assistant_summary()', 'context.game_year * 28', 'private.game_season_day_base(context.game_year)', 1),
    ('public.get_current_management_reward_targets()', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.get_federation_infrastructure_specialization(uuid,text)', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.get_game_day_ordinal(uuid,integer)', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.get_team_infrastructure_specialization(uuid,text)', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.halloween_item_target_state(uuid,text,uuid)', 'v_context.game_year*28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.halloween_use_item(uuid,text,uuid)', 'v_context.game_year*28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.publish_current_team_media_article(text,text,boolean)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.publish_current_team_media_article(text,text,boolean)', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.recover_current_empty_team_roster(jsonb,uuid)', 'v_context.game_year*28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.redeem_construction_time_reward(uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.redeem_instant_youth_promotion_reward(uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.settle_current_team_fan_club_sales()', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.settle_due_equipment_rnd_projects()', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.settle_due_fan_club_shop_sales()', 'v_target.game_year * 28', 'private.game_season_day_base(v_target.game_year)', 2),
    ('public.settle_due_infrastructure_projects()', 'game_year * 28', 'private.game_season_day_base(game_year)', 1),
    ('public.settle_due_infrastructure_projects_legacy_20260811()', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.settle_due_infrastructure_projects_legacy_20260812()', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.settle_due_infrastructure_specializations()', 'season.game_year * 28', 'private.game_season_day_base(season.game_year)', 1),
    ('public.settle_due_national_federation_infrastructure_projects()', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.settle_due_national_federation_school_plans()', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.settle_due_rider_performance_preparations()', 'game_year*28', 'private.game_season_day_base(game_year)', 1),
    ('public.settle_due_roster_rotation_recovery()', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.settle_due_staff_academy_trainings()', 'game_year * 28', 'private.game_season_day_base(game_year)', 1),
    ('public.settle_team_fan_club_sales_for_day(uuid,integer)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_equipment_rnd(uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_infrastructure_project(text,uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_infrastructure_project_legacy_20260811(text,uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_infrastructure_project_legacy_20260812(text,uuid,uuid)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_rider_performance_preparation(uuid,text)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_current_team_staff_academy_training(uuid,text)', 'v_context.game_year * 28', 'private.game_season_day_base(v_context.game_year)', 1),
    ('public.start_national_federation_infrastructure_project(text,text,text)', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.start_national_federation_school_cycling_plan(text,text)', 'v_season.game_year * 28', 'private.game_season_day_base(v_season.game_year)', 1),
    ('public.settle_due_national_federation_school_plans()', 'floor(v_plan.completes_game_day_index / 28)', 'private.game_year_from_day_index(v_plan.completes_game_day_index)', 1),
    ('private.get_dashboard_naturalization_alerts(uuid,uuid,uuid,integer,integer)', '(p_game_year-started.game_year)*28', '(private.game_season_day_base(p_game_year)-private.game_season_day_base(started.game_year))', 2),
    ('public.naturalize_current_team_youth_rider(uuid)', '(v_context.game_year - v_rider.progress_start_game_year) * 28', '(private.game_season_day_base(v_context.game_year) - private.game_season_day_base(v_rider.progress_start_game_year))', 1),
    ('public.sync_active_season_day()', '  v_starts_on date;', '  v_starts_on date;
  v_game_year integer;', 1),
    ('public.sync_active_season_day()', 'select season.id, season.starts_on, season.current_day_number::integer
  into v_season_id, v_starts_on, v_current_day', 'select season.id, season.starts_on, season.current_day_number::integer, season.game_year
  into v_season_id, v_starts_on, v_current_day, v_game_year', 1),
    ('public.sync_active_season_day()', 'least(
      28,', 'least(
      private.game_season_day_count(v_game_year),', 1),
    ('public.ensure_transfer_next_season(uuid)', 'v_current.ends_on + 28,', 'v_current.ends_on + private.game_season_day_count(v_current.game_year + 1),', 1),
    ('public.ensure_transfer_next_season(uuid)', 'from generate_series(1, 28) as day_number', 'from generate_series(1, private.game_season_day_count(v_current.game_year + 1)) as day_number', 1),
    ('private.ensure_recruited_rider_next_season_contract()', 'v_current.ends_on + 28,', 'v_current.ends_on + private.game_season_day_count(v_current.game_year + 1),', 1),
    ('public.renew_current_team_rider_until(uuid,integer)', 'v_next_season.ends_on + 28,', 'v_next_season.ends_on + private.game_season_day_count(v_next_season.game_year + 1),', 1),
    ('public.renew_current_team_rider(uuid)', 'and final_day.day_number = 28', 'and final_day.day_number = private.game_season_day_count(next_season.game_year)', 1),
    ('public.renew_current_team_rider_until(uuid,integer)', 'and final_day.day_number = 28', 'and final_day.day_number = private.game_season_day_count(season.game_year)', 1),
    ('public.renew_all_current_team_riders()', 'and final_day.day_number = 28', 'and final_day.day_number = private.game_season_day_count(next_season.game_year)', 1),
    ('public.rollover_game_season(uuid,boolean)', 'raise exception ''La saison ne peut pas etre cloturee avant le lendemain du jour 28.'';', 'raise exception ''La saison ne peut pas être clôturée avant le lendemain de J%.'', private.game_season_day_count(v_source.game_year);', 1),
    ('public.rollover_game_season(uuid,boolean)', 'raise exception ''La saison cible doit etre planifiee.'';
  end if;', 'raise exception ''La saison cible doit etre planifiee.'';
  end if;
  if v_target.game_year >= 7 and (v_target.starts_on is distinct from v_source.ends_on + 1
    or not private.game_season_calendar_complete(v_target.id)) then
    raise exception ''Le calendrier de la saison % doit être préparé avant la bascule.'', v_target.game_year;
  end if;', 1),
    ('public.rollover_game_season(uuid,boolean)', 'set status = ''completed'', current_day_number = 28', 'set status = ''completed'', current_day_number = private.game_season_day_count(v_source.game_year)', 1),
    ('public.rollover_game_season(uuid,boolean)', 'perform public.settle_team_season_finances(v_team.id, 28);', 'perform public.settle_team_season_finances(v_team.id, private.game_season_day_count(v_source.game_year));', 1),
    ('public.rollover_game_season(uuid,boolean)', '(select count(*) from public.season_days where season_id = v_target.id) <> 28', 'not private.game_season_calendar_complete(v_target.id)', 1),
    ('public.get_season_rollover_integrity(uuid,uuid)', '(select count(*) from public.season_days where season_id = p_target_season_id) = 28', 'private.game_season_calendar_complete(p_target_season_id)', 1),
    ('public.get_season_rollover_integrity(uuid,uuid)', 'x.status = ''pending'' and x.day_number <= 28', 'x.status = ''pending'' and x.day_number <= private.game_season_day_count(p_source_season_id)', 1),
    ('public.process_season_draft()', 'v_season.starts_on+27', 'v_season.ends_on', 2),
    ('public.process_season_draft()', 'v_season.starts_on+case when v_target_year>v_season.game_year then 28 else 0 end', 'case when v_target_year > v_season.game_year then v_season.ends_on + 1 else v_season.starts_on end', 1),
    ('public.get_season_draft_view(boolean)', 'v_season.starts_on+27', 'v_season.ends_on', 1),
    ('public.get_training_effective_day_number(uuid)', 'select day.day_number, day.calendar_date', 'select day.day_number, day.calendar_date, season.game_year', 1),
    ('public.get_training_effective_day_number(uuid)', 'return least(v_day.day_number + 1, 29);', 'return least(v_day.day_number + 1, private.game_season_day_count(v_day.game_year) + 1);', 1),
    ('public.activate_due_youth_training_modes(uuid,uuid,integer)', 'p_current_day_number not between 1 and 28', 'p_current_day_number not between 1 and private.game_season_day_count(p_current_season_id)', 1),
    ('public.settle_due_training_sessions()', '(10000.0 / 28.0)', '(10000.0 / private.game_season_day_count(v_season.game_year))', 1),
    ('public.settle_due_training_sessions()', '* 1000.0 / 28.0', '* 1000.0 / private.game_season_day_count(v_season.game_year)', 1),
    ('public.settle_due_free_agent_training(integer)', '(10000.0 / 28.0)', '(10000.0 / private.game_season_day_count(v_day.game_year))', 1),
    ('public.settle_due_free_agent_training(integer)', '* 1000.0 / 28.0', '* 1000.0 / private.game_season_day_count(v_day.game_year)', 1),
    ('public.get_game_day_ordinal(uuid,integer)', 'least(28, greatest(1, p_day_number))', 'least(private.game_season_day_count(season.game_year), greatest(1, p_day_number))', 1),
    ('private.get_dashboard_naturalization_alerts(uuid,uuid,uuid,integer,integer)', 'least(28,greatest(1,p_day_number))', 'least(private.game_season_day_count(p_game_year),greatest(1,p_day_number))', 1),
    ('private.get_dashboard_naturalization_alerts(uuid,uuid,uuid,integer,integer)', 'least(28,greatest(1,progress.active_since_day_number))', 'least(private.game_season_day_count(started.game_year),greatest(1,progress.active_since_day_number))', 1),
    ('public.sync_active_professional_naturalization_progress(uuid,uuid)', 'when v_previous_season_id is not null then 28', 'when v_previous_season_id is not null then private.game_season_day_count(v_previous_season_id)', 1),
    ('public.sync_active_professional_naturalization_progress(uuid,uuid)', 'least(28, greatest(1, eligible.start_day_number))', 'least(private.game_season_day_count(v_season.game_year), greatest(1, eligible.start_day_number))', 1),
    ('public.pause_rider_naturalization_progress(uuid,uuid,integer)', 'least(28, greatest(1, coalesce(p_day_number, 1)))', 'least(private.game_season_day_count(season.game_year), greatest(1, coalesce(p_day_number, 1)))', 1),
    ('public.handle_rider_contract_transition()', 'case when tg_op = ''DELETE'' then 28 else new.left_day_number end', 'case when tg_op = ''DELETE'' then private.game_season_day_count(old.end_season_id) else new.left_day_number end', 1),
    ('private.cleanup_deferred_transfer_departure()', 'old.end_season_id,28);', 'old.end_season_id,private.game_season_day_count(old.end_season_id));', 1),
    ('public.get_rider_contract_team_for_day(uuid,uuid)', 'coalesce(contract.left_day_number, 28)', 'coalesce(contract.left_day_number, private.game_season_day_count(left_season.game_year))', 1),
    ('public.settle_due_free_agent_training(integer)', 'coalesce(contract.left_day_number, 28)', 'coalesce(contract.left_day_number, private.game_season_day_count(ends.game_year))', 1),
    ('public.start_current_team_youth_scouting(uuid,uuid,integer)', 'v_context.current_day_number + p_duration_days - 1 > 28', 'v_context.current_day_number + p_duration_days - 1 > private.game_season_day_count(v_context.season_id)', 1),
    ('public.redeem_current_daily_reward_without_high_performance_cap(uuid,uuid,text,text,uuid)', 'v_context.current_day_number, 28', 'v_context.current_day_number, private.game_season_day_count(v_context.season_id)', 1),
    ('public.redeem_current_daily_reward_without_high_performance_cap(uuid,uuid,text,text,uuid)', 'least(28, v_context.current_day_number + v_duration - 1)', 'least(private.game_season_day_count(v_context.season_id), v_context.current_day_number + v_duration - 1)', 1),
    ('public.book_current_team_form_camps(uuid[],text,integer,integer)', 'or p_start_day_number not between 1 and 28
    or p_end_day_number not between p_start_day_number and 28 then', 'or p_start_day_number not between 1 and private.game_season_day_count(7)
    or p_end_day_number not between p_start_day_number and private.game_season_day_count(7) then', 1),
    ('public.book_current_team_form_camps(uuid[],text,integer,integer)', 'raise exception ''Aucune équipe active ne permet de programmer ce stage.'';
  end if;', 'raise exception ''Aucune équipe active ne permet de programmer ce stage.'';
  end if;
  if p_end_day_number > private.game_season_day_count(v_context.season_id) then
    raise exception ''La plage de stage demandée dépasse la saison.'';
  end if;', 1),
    ('public.book_current_team_stage_reconnaissance(uuid,uuid[],integer,uuid)', 'p_start_day_number not between 1 and 27', 'p_start_day_number not between 1 and private.game_season_day_count(7) - 1', 1),
    ('public.book_current_team_stage_reconnaissance(uuid,uuid[],integer,uuid)', 'if v_end_day > 28 then', 'if v_end_day > private.game_season_day_count(v_context.season_id) then', 1),
    ('public.book_current_team_stage_reconnaissance(uuid,uuid[],uuid)', 'if v_end_day > 28 then', 'if v_end_day > private.game_season_day_count(v_context.season_id) then', 1),
    ('public.request_current_team_form_camp_interruption(uuid)', 'coalesce(season.current_day_number, 1)::integer as current_day_number', 'coalesce(season.current_day_number, 1)::integer as current_day_number, season.game_year', 1),
    ('public.request_current_team_form_camp_interruption(uuid)', 'v_camp.current_day_number >= 28', 'v_camp.current_day_number >= private.game_season_day_count(v_camp.game_year)', 1),
    ('public.request_current_team_reconnaissance_interruption(uuid)', 'coalesce(season.current_day_number, 1)::integer as current_day_number', 'coalesce(season.current_day_number, 1)::integer as current_day_number, season.game_year', 1),
    ('public.request_current_team_reconnaissance_interruption(uuid)', 'v_reconnaissance.current_day_number >= 28', 'v_reconnaissance.current_day_number >= private.game_season_day_count(v_reconnaissance.game_year)', 1),
    ('public.settle_team_fan_club_sales_for_day(uuid,integer)', 'and p_day_number between 1 and 28', 'and p_day_number between 1 and private.game_season_day_count(season.game_year)', 1),
    ('public.settle_fan_club_when_team_season_completes()', 'public.settle_team_fan_club_sales_for_day(new.id, 28)', 'public.settle_team_fan_club_sales_for_day(new.id, private.game_season_day_count(new.season_id))', 1),
    ('public.ensure_fan_club_wholesale_prices(uuid,integer)', 'p_through_day > 28', 'p_through_day > private.game_season_day_count(p_season_id)', 1),
    ('public.prepare_cyclogazette_season_gala(uuid)', 'v_season.current_day_number = 28', 'v_season.current_day_number = private.game_season_day_count(v_season.game_year)', 1),
    ('private.award_night_auction_trophies(uuid)', 'least(28, coalesce(season.current_day_number, 1))', 'least(private.game_season_day_count(season.game_year), coalesce(season.current_day_number, 1))', 2),
    ('private.evaluate_medical_crisis_trophies_for_team(uuid)', 'least(28, coalesce(v_context.current_day_number, 1))', 'least(private.game_season_day_count(v_context.game_year), coalesce(v_context.current_day_number, 1))', 1),
    ('private.evaluate_medical_crisis_trophies_for_team(uuid)', '    season.current_day_number,', '    season.current_day_number, season.game_year,', 1),
    ('private.get_federation_hosting_charter_totals(uuid)', 'coalesce(contract.left_day_number, 28)', 'coalesce(contract.left_day_number, private.game_season_day_count(last_season.game_year))', 1),
    ('private.get_quadrennial_games_club_beneficiaries(uuid)', 'coalesce(c.left_day_number, 28)', 'coalesce(c.left_day_number, private.game_season_day_count(last_season.game_year))', 1),
    ('private.apply_fidele_contract_morale()', 'coalesce(previous.left_day_number, 28) = 28', 'coalesce(previous.left_day_number, private.game_season_day_count(v_day.game_year - 1)) = private.game_season_day_count(v_day.game_year - 1)', 1),
    ('private.apply_fidele_contract_morale()', 'coalesce(previous.left_day_number, 28)', 'coalesce(previous.left_day_number, private.game_season_day_count(coalesce(actual_end.game_year, scheduled_end.game_year)))', 2),
    ('private.apply_fidele_contract_morale()', 'coalesce(history.left_day_number, 28)', 'coalesce(history.left_day_number, private.game_season_day_count(coalesce(actual_end.game_year, scheduled_end.game_year)))', 1),
    ('private.apply_fidele_contract_morale()', '(tenure.year, 28)', '(tenure.year, private.game_season_day_count(tenure.year))', 1),
    ('private.apply_team_rivalry_reward(uuid,text,uuid,uuid,integer,numeric,text)', 'coalesce(season.current_day_number, 28)', 'coalesce(season.current_day_number, private.game_season_day_count(season.game_year))', 2),
    ('public.claim_current_game_objective(text)', 'least(28, v_context.current_day_number)', 'least(private.game_season_day_count(v_context.season_id), v_context.current_day_number)', 1),
    ('public.claim_current_cyclo_stickers_achievement(text,text)', 'least(28,v_context.current_day_number)', 'least(private.game_season_day_count(v_context.season_id),v_context.current_day_number)', 1),
    ('public.claim_current_newcomer_journey_step(text)', 'least(28, coalesce(season.current_day_number, 1))', 'least(private.game_season_day_count(season.game_year), coalesce(season.current_day_number, 1))', 2),
    ('private.set_initial_career_finance_start()', 'least(28, coalesce(season.current_day_number, 1))', 'least(private.game_season_day_count(season.game_year), coalesce(season.current_day_number, 1))', 1)
  ) as patches(signature, before_text, after_text, occurrences)
  loop
    v_definition := replace(pg_catalog.pg_get_functiondef(v_patch.signature::regprocedure), chr(13), '');
    v_found := (length(v_definition) - length(replace(v_definition, v_patch.before_text, ''))) / length(v_patch.before_text);
    if v_found <> v_patch.occurrences then
      raise exception 'Unexpected season clock expression in %: % (% instead of %).',
        v_patch.signature, v_patch.before_text, v_found, v_patch.occurrences;
    end if;
    execute replace(v_definition, v_patch.before_text, v_patch.after_text);
  end loop;
end;
$clock_patches$;

comment on function public.get_training_effective_day_number(uuid) is
  'Returns the editable training day, or the next-season sentinel after the final morning session.';
comment on function public.settle_due_season_rollovers() is
  'Closes seasons after their configured final calendar day, Europe/Paris.';

commit;
