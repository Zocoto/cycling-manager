begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'cyclostratege-rnd-time-consumables-20261216';

-- Extend the installed effect list without replacing unrelated reward types.
do $catalog_constraint$
declare
  v_check text;
begin
  select pg_get_expr(conbin, conrelid) into v_check
  from pg_constraint
  where conrelid = 'public.daily_reward_catalog'::regclass
    and conname = 'daily_reward_catalog_effect_allowed' and contype = 'c';
  if v_check is null or strpos(v_check, '''construction_time_reduction''') = 0
    or strpos(v_check, '''equipment_rnd_time_reduction''') > 0 then
    raise exception 'Unexpected daily reward effect constraint for R&D acceleration.';
  end if;
  alter table public.daily_reward_catalog drop constraint daily_reward_catalog_effect_allowed;
  execute format('alter table public.daily_reward_catalog add constraint daily_reward_catalog_effect_allowed check ((%s) or effect_kind = ''equipment_rnd_time_reduction'')', v_check);
end;
$catalog_constraint$;

insert into public.daily_reward_catalog (
  reward_key, name, description, effect_summary, importance,
  effect_kind, effect_payload, icon_key, is_active
) values
  ('rnd-test-notebook', 'Carnet d’essais',
    'Les relevés du laboratoire raccourcissent les essais d’une recherche R&D en cours.',
    'Retire 2 jours à une recherche R&D active · 1 jour minimum restant',
    4, 'equipment_rnd_time_reduction', '{"days":2}'::jsonb, 'rnd-notebook', false),
  ('rnd-innovation-protocol', 'Protocole d’innovation',
    'Une méthode d’expérimentation avancée accélère les essais d’une recherche R&D en cours.',
    'Retire 7 jours à une recherche R&D active · 1 jour minimum restant',
    7, 'equipment_rnd_time_reduction', '{"days":7}'::jsonb, 'rnd-innovation', false)
on conflict (reward_key) do update set
  name = excluded.name, description = excluded.description,
  effect_summary = excluded.effect_summary, importance = excluded.importance,
  effect_kind = excluded.effect_kind, effect_payload = excluded.effect_payload,
  icon_key = excluded.icon_key, is_active = excluded.is_active;

insert into public.inventory_catalog_items (
  item_key, name, category, rarity, description, effect_summary,
  effect_payload, icon_key, is_consumable, status
) values
  ('rnd-test-notebook', 'Carnet d’essais', 'other', 'uncommon',
    'Les relevés du laboratoire raccourcissent les essais d’une recherche R&D en cours.',
    'Retire 2 jours à une recherche R&D active · 1 jour minimum restant',
    '{"effectKind":"equipment_rnd_time_reduction","days":2,"level":4}'::jsonb,
    'rnd-notebook', true, 'active'),
  ('rnd-innovation-protocol', 'Protocole d’innovation', 'other', 'rare',
    'Une méthode d’expérimentation avancée accélère les essais d’une recherche R&D en cours.',
    'Retire 7 jours à une recherche R&D active · 1 jour minimum restant',
    '{"effectKind":"equipment_rnd_time_reduction","days":7,"level":7}'::jsonb,
    'rnd-innovation', true, 'active')
on conflict (item_key) do update set
  name = excluded.name, category = excluded.category, rarity = excluded.rarity,
  description = excluded.description, effect_summary = excluded.effect_summary,
  effect_payload = excluded.effect_payload, icon_key = excluded.icon_key,
  is_consumable = excluded.is_consumable, status = excluded.status, updated_at = now();

-- Pair the two representations only when their audited effects match exactly.
-- Existing architect tools and every other equivalence retain their identity.
do $equivalence$
declare
  v_definition text;
  v_anchor constant text := 'select coalesce((select mapping.canonical from (values';
begin
  v_definition := replace(pg_get_functiondef('private.inventory_consumable_equivalence(text,text,text,jsonb)'::regprocedure), chr(13), '');
  if strpos(v_definition, '''rnd-test-notebook''') > 0
    or strpos(v_definition, '''rnd-innovation-protocol''') > 0
    or length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) then
    raise exception 'Unexpected inventory equivalence definition for R&D acceleration.';
  end if;
  execute replace(v_definition, v_anchor, v_anchor || E'\n'
    || $mapping$    ('daily_reward','rnd-test-notebook','equipment_rnd_time_reduction','{"days":2}'::jsonb,'rnd-test-notebook'),
    ('item','rnd-test-notebook','other','{"effectKind":"equipment_rnd_time_reduction","days":2,"level":4}'::jsonb,'rnd-test-notebook'),
    ('daily_reward','rnd-innovation-protocol','equipment_rnd_time_reduction','{"days":7}'::jsonb,'rnd-innovation-protocol'),
    ('item','rnd-innovation-protocol','other','{"effectKind":"equipment_rnd_time_reduction","days":7,"level":7}'::jsonb,'rnd-innovation-protocol'),$mapping$);
end;
$equivalence$;

-- No owned items are granted or rewritten. Existing permanent-gift and generic
-- inventory rollover rules automatically cover these ordinary consumables.
create table private.equipment_rnd_time_reward_receipts (
  request_id uuid primary key,
  director_id uuid not null references public.sporting_directors(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  project_id uuid not null references public.equipment_rnd_projects(id) on delete cascade,
  reward_key text not null check (reward_key in ('rnd-test-notebook', 'rnd-innovation-protocol')),
  quantity_applied integer not null check (quantity_applied between 1 and 1000),
  days_removed integer not null check (days_removed > 0),
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  created_at timestamptz not null default now()
);
alter table private.equipment_rnd_time_reward_receipts enable row level security;
revoke all on private.equipment_rnd_time_reward_receipts from public, anon, authenticated, service_role;

-- A lazy presentation read using the same persisted season clock as normal
-- R&D settlement, without changing that clock or settling gameplay work.
create function public.get_current_equipment_rnd_reward_targets()
returns jsonb language plpgsql stable security definer set search_path = ''
set statement_timeout = '2s'
as $$
declare
  v_context record;
  v_game_day integer;
  v_projects jsonb;
begin
  if auth.uid() is null then raise exception using errcode = '42501', message = 'Vous devez être connecté.'; end if;
  select assignment.team_id, season.game_year, season.current_day_number into v_context
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment on assignment.sporting_director_id = director.id
    and assignment.role = 'general_manager' and assignment.status = 'active'
  join public.seasons as season on season.status = 'active'
  join public.team_seasons as team_season on team_season.team_id = assignment.team_id and team_season.season_id = season.id
    and team_season.status in ('planned', 'active')
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1;
  if not found then return jsonb_build_object('projects', '[]'::jsonb); end if;

  v_game_day := private.game_season_day_base(v_context.game_year)
    + coalesce(v_context.current_day_number, 1) - 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', project.id,
    'name', coalesce(nullif(btrim(project.prototype_name), ''), item.name),
    'engineerName', nullif(concat_ws(' ', member.first_name, member.last_name), ''),
    'remainingDays', greatest(0, project.completes_game_day_index - v_game_day),
    'completesGameDayIndex', project.completes_game_day_index
  ) order by project.completes_game_day_index, project.created_at, project.id), '[]'::jsonb)
  into v_projects
  from public.equipment_rnd_projects as project
  join public.equipment_catalog_items as item on item.id = project.input_equipment_item_id
  left join public.staff_contracts as contract on contract.id = project.engineer_contract_id
  left join public.staff_members as member on member.id = contract.staff_member_id
  where project.team_id = v_context.team_id and project.status = 'active';
  return jsonb_build_object('projects', v_projects);
end;
$$;
revoke all on function public.get_current_equipment_rnd_reward_targets() from public, anon, service_role;
grant execute on function public.get_current_equipment_rnd_reward_targets() to authenticated;

create function public.redeem_equipment_rnd_time_reward(
  p_reward_key text, p_project_id uuid, p_quantity integer, p_request_id uuid
)
returns jsonb language plpgsql security definer set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '8s'
as $$
declare
  v_context record;
  v_season record;
  v_receipt private.equipment_rnd_time_reward_receipts%rowtype;
  v_project public.equipment_rnd_projects%rowtype;
  v_stock record;
  v_gift record;
  v_days integer;
  v_level integer;
  v_reward_name text;
  v_game_day integer;
  v_remaining_days integer;
  v_applied_days integer;
  v_needed integer := p_quantity;
  v_take integer;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception using errcode = '42501', message = 'Vous devez être connecté.'; end if;
  if p_reward_key is null or p_reward_key not in ('rnd-test-notebook', 'rnd-innovation-protocol')
    or p_project_id is null or p_request_id is null
    or p_quantity is null or p_quantity not between 1 and 1000 then
    raise exception 'Choisissez un consommable, une recherche et une quantité valides.';
  end if;
  v_days := case p_reward_key when 'rnd-test-notebook' then 2 else 7 end;
  v_level := case p_reward_key when 'rnd-test-notebook' then 4 else 7 end;

  select director.id as director_id, assignment.team_id, season.id as season_id,
    team_season.id as team_season_id into v_context
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment on assignment.sporting_director_id = director.id
    and assignment.role = 'general_manager' and assignment.status = 'active'
  join public.seasons as season on season.status = 'active'
  join public.team_seasons as team_season on team_season.team_id = assignment.team_id and team_season.season_id = season.id
    and team_season.status in ('planned', 'active')
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1;
  if not found then raise exception 'Aucune équipe active ne correspond au Directeur Sportif.'; end if;

  if not pg_try_advisory_xact_lock(hashtextextended('equipment-rnd-time-request:' || p_request_id::text, 0)) then
    raise exception 'Cette accélération R&D est déjà en cours. Réessayez dans quelques secondes.' using errcode = '55P03';
  end if;
  select * into v_receipt from private.equipment_rnd_time_reward_receipts where request_id = p_request_id;
  if found then
    if v_receipt.director_id <> v_context.director_id or v_receipt.team_id <> v_context.team_id
      or v_receipt.project_id <> p_project_id or v_receipt.reward_key <> p_reward_key
      or v_receipt.quantity_applied <> p_quantity then
      raise exception 'Cette demande correspond déjà à une autre accélération R&D.';
    end if;
    return v_receipt.response || jsonb_build_object('alreadyApplied', true);
  end if;

  -- Season/team/project first; NOWAIT on stock also avoids waiting on a legacy
  -- stock-first workflow. Rollover, another accelerator and normal finalization
  -- cannot change the chosen project while this transaction owns its row.
  select season.game_year, season.current_day_number into v_season
  from public.seasons as season where season.id = v_context.season_id and season.status = 'active'
  for share nowait;
  if not found then raise exception 'La saison a changé. Actualisez la page.'; end if;
  perform 1 from public.team_seasons
  where id = v_context.team_season_id and team_id = v_context.team_id
    and season_id = v_context.season_id and status in ('planned', 'active')
  for update nowait;
  if not found then raise exception 'La saison a changé. Actualisez la page.'; end if;
  perform 1
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment on assignment.sporting_director_id = director.id
    and assignment.role = 'general_manager' and assignment.status = 'active'
  where director.id = v_context.director_id and director.auth_user_id = auth.uid()
    and director.status = 'active' and assignment.team_id = v_context.team_id
  for share of director, assignment nowait;
  if not found then raise exception 'Aucune équipe active ne correspond au Directeur Sportif.'; end if;
  v_game_day := private.game_season_day_base(v_season.game_year)
    + coalesce(v_season.current_day_number, 1) - 1;

  select * into v_project from public.equipment_rnd_projects as project
  where project.id = p_project_id and project.team_id = v_context.team_id and project.status = 'active'
  for update nowait;
  if not found then raise exception 'Cette recherche R&D n’est plus active.'; end if;
  v_remaining_days := v_project.completes_game_day_index - v_game_day;
  if v_remaining_days <= 1 then
    raise exception 'Cette recherche se termine déjà dans un jour : aucun accélérateur n’est nécessaire.';
  end if;
  if p_quantity > ceil((v_remaining_days - 1)::numeric / v_days)::integer then
    raise exception 'La quantité demandée dépasse le nombre d’objets utiles pour cette recherche R&D.';
  end if;
  v_applied_days := least(p_quantity * v_days, v_remaining_days - 1);

  select catalog.name into v_reward_name from public.daily_reward_catalog as catalog
  where catalog.reward_key = p_reward_key and catalog.effect_kind = 'equipment_rnd_time_reduction'
    and catalog.effect_payload = jsonb_build_object('days', v_days) and catalog.is_active;
  if not found then raise exception 'Ce consommable R&D n’est plus disponible.'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('inventory-consumable-use:' || v_context.team_season_id::text || ':' || p_reward_key, 0)) then
    raise exception 'Un consommable R&D est déjà en cours d’utilisation. Réessayez.' using errcode = '55P03';
  end if;

  -- The exact same variant can span generic stock and permanent daily gifts.
  -- Any insufficient stock or downstream error rolls back every consumed unit.
  for v_stock in
    select stock.id, stock.quantity from public.team_item_inventory as stock
    join public.inventory_catalog_items as catalog on catalog.id = stock.inventory_item_id
      and catalog.item_key = p_reward_key and catalog.category = 'other'
      and catalog.effect_payload = jsonb_build_object('effectKind', 'equipment_rnd_time_reduction', 'days', v_days, 'level', v_level)
      and catalog.status = 'active' and catalog.is_consumable
    where stock.team_season_id = v_context.team_season_id and stock.quantity > 0
    order by stock.acquired_at, stock.id for update of stock nowait
  loop
    v_take := least(v_needed, v_stock.quantity);
    if v_take = v_stock.quantity then delete from public.team_item_inventory where id = v_stock.id;
    else update public.team_item_inventory set quantity = quantity - v_take, updated_at = now() where id = v_stock.id; end if;
    v_needed := v_needed - v_take;
    exit when v_needed = 0;
  end loop;
  if v_needed > 0 then
    for v_gift in
      select gift.id from public.daily_reward_inventory as gift
      join public.daily_reward_catalog as catalog on catalog.reward_key = gift.reward_key
        and catalog.reward_key = p_reward_key and catalog.effect_kind = 'equipment_rnd_time_reduction'
        and catalog.effect_payload = jsonb_build_object('days', v_days) and catalog.is_active
      where gift.sporting_director_id = v_context.director_id and gift.team_season_id = v_context.team_season_id
        and gift.status = 'available' and gift.expires_after_game_year = 2147483647
      order by gift.acquired_at, gift.id limit v_needed for update of gift nowait
    loop
      update public.daily_reward_inventory set status = 'used', used_at = now(),
        usage_payload = jsonb_build_object('requestId', p_request_id, 'projectId', p_project_id,
          'rewardKey', p_reward_key, 'quantityApplied', p_quantity, 'daysRemoved', v_applied_days)
      where id = v_gift.id;
      v_needed := v_needed - 1;
    end loop;
  end if;
  if v_needed > 0 then raise exception 'Le contingent disponible est insuffisant pour cette recherche R&D.'; end if;

  -- Change only the deadline. The launch's engineer, success rate, investment,
  -- focus and frozen input/profile remain intact. The unchanged normal due
  -- settlement remains the sole path that draws an outcome or makes a prototype.
  update public.equipment_rnd_projects
  set completes_game_day_index = v_project.completes_game_day_index - v_applied_days
  where id = p_project_id;
  v_result := jsonb_build_object('projectId', p_project_id, 'rewardKey', p_reward_key,
    'quantityApplied', p_quantity, 'daysRemoved', v_applied_days,
    'remainingDays', v_remaining_days - v_applied_days, 'alreadyApplied', false,
    'message', v_reward_name || ' × ' || p_quantity::text || ' utilisé(s) : '
      || v_applied_days::text || ' jour(s) retiré(s), '
      || (v_remaining_days - v_applied_days)::text || ' restant(s) pour cette recherche R&D.');
  insert into private.equipment_rnd_time_reward_receipts(
    request_id, director_id, team_id, project_id, reward_key, quantity_applied, days_removed, response
  ) values (
    p_request_id, v_context.director_id, v_context.team_id, p_project_id,
    p_reward_key, p_quantity, v_applied_days, v_result
  );
  return v_result;
exception when lock_not_available then
  raise exception 'Une opération concernant cette recherche ou cet inventaire est en cours. Réessayez dans quelques secondes.' using errcode = '55P03';
end;
$$;
revoke all on function public.redeem_equipment_rnd_time_reward(text, uuid, integer, uuid) from public, anon, service_role;
grant execute on function public.redeem_equipment_rnd_time_reward(text, uuid, integer, uuid) to authenticated;

comment on function public.redeem_equipment_rnd_time_reward(text, uuid, integer, uuid) is
  'Consomme atomiquement le nombre utile de Carnets d’essais ou Protocoles d’innovation et raccourcit une recherche R&D avec un jour minimum restant ; reçu idempotent, aucun recalcul du projet.';
notify pgrst, 'reload schema';
commit;
