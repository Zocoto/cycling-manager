begin;
set local lock_timeout = '1s';
set local statement_timeout = '12s';

-- Replays carry wear between stages. Keep only the settled value and limit
-- once the replay itself is archived, with no backfill of earlier races.
alter table public.stage_results
  add column tour_wear numeric(5, 2),
  add column tour_wear_limit smallint,
  add constraint stage_results_tour_wear_range check (
    (tour_wear is null and tour_wear_limit is null)
    or (
      tour_wear is not null and tour_wear_limit is not null
      and tour_wear_limit in (100, 110)
      and tour_wear between 0 and tour_wear_limit
    )
  ) not valid,
  drop constraint stage_results_abandonment_reason_allowed,
  add constraint stage_results_abandonment_reason_allowed check (
    abandonment_reason in ('crash', 'injury', 'illness', 'mechanical', 'other', 'tour_wear')
  ) not valid;

alter table public.race_results
  drop constraint race_results_abandonment_reason_allowed,
  add constraint race_results_abandonment_reason_allowed check (
    abandonment_reason in ('crash', 'injury', 'illness', 'mechanical', 'other', 'tour_wear')
  ) not valid;

comment on column public.stage_results.tour_wear is 'Usure individuelle à la fin de l’étape homologuée.';
comment on column public.stage_results.tour_wear_limit is 'Seuil d’abandon verrouillé pour le coureur sur ce tour.';

-- Extend only the row projection. Preserve serialization, equipment snapshots
-- and the race-load ledger on both sides of replacement.
do $stage_writer$
declare
  v_source text := pg_get_functiondef('public.replace_official_stage_results(uuid,jsonb)'::regprocedure);
  v_column constant text := '    injury_id, equipment_snapshot,';
  v_value constant text := '    payload.injury_id, payload.equipment_snapshot,';
  v_type constant text := '    injury_id uuid, equipment_snapshot jsonb,';
begin
  if strpos(v_source, v_column) = 0 or strpos(v_source, v_value) = 0
    or strpos(v_source, v_type) = 0
    or strpos(v_source, 'prepare_s6_race_load_replacement') = 0
    or strpos(v_source, 'finish_s6_race_load_replacement') = 0 then
    raise exception 'Unexpected official stage result writer';
  end if;
  execute replace(replace(replace(v_source,
    v_column, v_column || ' tour_wear, tour_wear_limit,'),
    v_value, v_value || ' payload.tour_wear, payload.tour_wear_limit,'),
    v_type, v_type || ' tour_wear numeric, tour_wear_limit smallint,');
end;
$stage_writer$;

-- Keep the regular profile/effort cost of form. On wear-enabled tours only,
-- a neutral REC value removes the old form discount. Consult the lightweight
-- scenario identifier once per stage, not the replay payload or rider rows.
do $stage_conditions$
declare
  v_source text := replace(pg_get_functiondef('public.settle_finished_race_conditions()'::regprocedure), chr(13), '');
  v_stage constant text := E'      race.race_format\n    from public.stages as stage';
  v_join constant text := E'      on season_day.id = stage.season_day_id\n';
  v_departure constant text := E'      and stage.departure_at is not null\n';
  v_unsettled_roster constant text := E'            and unsettled_registration.status = ''accepted''\n';
  v_roster constant text := E'      where registration.race_edition_id = target_stage.race_edition_id\n';
  v_recovery constant text := E'        target_roster.recovery\n      );';
begin
  if strpos(v_source, v_stage) = 0 or strpos(v_source, v_join) = 0
    or strpos(v_source, v_departure) = 0 or strpos(v_source, v_roster) = 0
    or strpos(v_source, v_unsettled_roster) = 0
    or strpos(v_source, v_recovery) = 0
    or strpos(v_source, 'form_loss := public.calculate_prepared_stage_form_cost(') = 0 then
    raise exception 'Unexpected official stage condition writer';
  end if;
  v_source := replace(v_source, v_stage, $projection$
      race.race_format,
      coalesce(scenario.engine_version like '%+tour-wear-v1', false) as uses_tour_wear
    from public.stages as stage$projection$);
  v_source := replace(v_source, v_join, v_join || $join$
    left join public.official_stage_simulations as scenario
      on race.race_format = 'stage_race' and scenario.stage_id = stage.id
$join$);
  -- The broader health job can run at the finish clock before the stage is
  -- computed. Wait for the lock on prospective tours so REC is applied once.
  v_source := replace(v_source, v_departure, v_departure || $wait$
      and not (
        race.race_format = 'stage_race'
        and stage.departure_at >= timestamptz '2026-12-16 23:00:00+00'
        and scenario.stage_id is null
        and exists (
          select 1 from public.stages as opening_stage
          where opening_stage.race_edition_id = edition.id and opening_stage.stage_number = 1
            and opening_stage.status <> 'cancelled'
            and opening_stage.departure_at >= timestamptz '2026-12-16 23:00:00+00'
        )
        and exists (
          select 1 from public.stages as later_stage
          where later_stage.race_edition_id = edition.id and later_stage.stage_number > 1
        )
      )
$wait$);
  v_source := replace(v_source, v_unsettled_roster, v_unsettled_roster || $unsettled$
            and (
              (scenario.engine_version like '%+tour-wear-v1') is not true
              or exists (
                select 1 from public.stage_results as current_result
                where current_result.stage_id = stage.id
                  and current_result.race_roster_id = unsettled_roster.id
                  and current_result.status <> 'did_not_start'
              )
            )
$unsettled$);
  -- A catch-up may lock several stages before publishing them. Apply form only
  -- to riders who actually started each wear-enabled stage once its rows exist.
  v_source := replace(v_source, v_roster, v_roster || $starters$
        and (
          not target_stage.uses_tour_wear
          or exists (
            select 1 from public.stage_results as current_result
            where current_result.stage_id = target_stage.id
              and current_result.race_roster_id = roster.id
              and current_result.status <> 'did_not_start'
          )
        )
$starters$);
  execute replace(v_source, v_recovery,
    E'        case when target_stage.uses_tour_wear then 50 else target_roster.recovery end\n      );');
end;
$stage_conditions$;

-- A feature suffix identifies the wear rules, without changing how the base
-- engine version is compared for the existing all-in time trial cost.
do $time_trial_version$
declare
  v_source text := pg_get_functiondef('public.calculate_prepared_stage_form_cost(uuid,uuid,numeric)'::regprocedure);
  v_parser constant text := $parser$substring(v_engine_version from '-v([0-9]+)$')$parser$;
begin
  if strpos(v_source, v_parser) = 0 then
    raise exception 'Unexpected time trial engine version parser';
  end if;
  execute replace(v_source, v_parser,
    $parser$substring(split_part(v_engine_version, '+', 1) from '-v([0-9]+)$')$parser$);
end;
$time_trial_version$;

do $extend_catalog$
declare
  v_constraint text;
begin
  select pg_get_expr(conbin, conrelid) into v_constraint
  from pg_constraint
  where conrelid = 'public.special_ability_catalog'::regclass
    and conname = 'special_ability_catalog_code_allowed' and contype = 'c';
  if v_constraint is null then
    raise exception 'Unexpected special ability catalogue constraint';
  end if;
  alter table public.special_ability_catalog drop constraint special_ability_catalog_code_allowed;
  execute format(
    'alter table public.special_ability_catalog add constraint special_ability_catalog_code_allowed check ((%s) or code = ''tour_resilience'')',
    v_constraint
  );
end;
$extend_catalog$;

insert into public.special_ability_catalog (
  code, name, effect_description, icon_key, medallion_tone
) values (
  'tour_resilience', 'Dépassement',
  'Repousse le seuil d’abandon par usure à 110 % sur les courses par étapes.',
  'stage_course', 'copper'
)
on conflict (code) do update set
  name = excluded.name,
  effect_description = excluded.effect_description,
  icon_key = excluded.icon_key,
  medallion_tone = excluded.medallion_tone,
  is_active = true;

insert into public.inventory_catalog_items (
  item_key, name, category, rarity, description, effect_summary, effect_payload, icon_key, is_consumable
)
select 'medallion-tour-resilience', 'Médaillon Dépassement', 'special_ability', 'epic',
  'Un médaillon cuivré pour les coureurs qui savent aller au bout d’un tour.',
  effect_description, jsonb_build_object('abilityCode', code), 'medallion', true
from public.special_ability_catalog
where code = 'tour_resilience'
on conflict (item_key) do update set
  name = excluded.name,
  category = excluded.category,
  rarity = excluded.rarity,
  description = excluded.description,
  effect_summary = excluded.effect_summary,
  effect_payload = excluded.effect_payload,
  icon_key = excluded.icon_key,
  is_consumable = excluded.is_consumable,
  status = 'active',
  updated_at = now();

notify pgrst, 'reload schema';
commit;
