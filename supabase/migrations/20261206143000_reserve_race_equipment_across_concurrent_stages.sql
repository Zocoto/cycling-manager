begin;
set local lock_timeout = '1s';
set local statement_timeout = '10s';

-- Each stage can reuse the permanent equipment of its own starters.
-- Only the extra copies drawn from the club reserve compete across stages.
create function private.get_race_equipment_slot_usage(
  p_team_season_id uuid,
  p_stage_ids uuid[],
  p_item_ids uuid[] default null
)
returns table (
  stage_id uuid,
  equipment_item_id uuid,
  reserved_quantity integer,
  required_quantity integer
)
language sql stable set search_path = ''
as $$
  with eligible_stages as materialized (
    select stage.id, stage.race_edition_id, stage.season_day_id, stage.day_slot,
      registration.id as registration_id
    from public.race_registrations registration
    join public.race_editions edition on edition.id = registration.race_edition_id
      and edition.status not in ('completed', 'cancelled')
    join public.stages stage on stage.race_edition_id = edition.id
      and stage.status not in ('completed', 'cancelled')
      and stage.departure_at >= now() - interval '1 hour'
    where registration.team_season_id = p_team_season_id
      and public.is_race_registration_preparable(registration.id)
  ), targets as materialized (
    select * from eligible_stages where p_stage_ids is null or id = any(p_stage_ids)
  ), slots as materialized (
    select distinct season_day_id, day_slot from targets
  ), roster as materialized (
    select distinct stage.id as stage_id, entry.rider_id
    from slots
    join eligible_stages stage using (season_day_id, day_slot)
    join public.race_rosters entry on entry.race_registration_id = stage.registration_id
      and entry.status in ('selected', 'confirmed')
    where not exists (
      select 1 from public.stage_rider_unavailabilities unavailable
      where unavailable.race_edition_id = stage.race_edition_id
        and unavailable.rider_id = entry.rider_id
    )
  ), permanent as materialized (
    select assignment.rider_id, assignment.slot_type, assignment.equipment_item_id
    from public.team_seasons team
    join public.rider_contracts contract on contract.team_id = team.team_id
      and contract.status = 'active'
    join public.rider_equipment_assignments assignment on assignment.rider_id = contract.rider_id
    where team.id = p_team_season_id
  ), committed as (
    select quantity.equipment_item_id, count(*)::integer as quantity
    from (
      select equipment_item_id from permanent
      union all
      select pending.equipment_item_id from public.rider_equipment_pending_assignments pending
      where pending.team_season_id = p_team_season_id
    ) quantity
    join public.equipment_catalog_items item on item.id = quantity.equipment_item_id
      and item.acquisition_channel <> 'equipment_partner'
    where p_item_ids is null or quantity.equipment_item_id = any(p_item_ids)
    group by quantity.equipment_item_id
  ), stage_slots as (
    select roster.stage_id, equipped.equipment_item_id as permanent_item,
      case when planned.id is null then equipped.equipment_item_id
        else planned.equipment_item_id end as planned_item
    from roster
    cross join (values
      ('helmet'), ('gloves'), ('bib_shorts'), ('glasses'), ('shoes'),
      ('front_wheel'), ('rear_wheel'), ('frame')
    ) as position(slot_type)
    left join permanent equipped on equipped.rider_id = roster.rider_id
      and equipped.slot_type = position.slot_type
    left join public.race_stage_equipment_assignments planned
      on planned.team_season_id = p_team_season_id and planned.stage_id = roster.stage_id
      and planned.rider_id = roster.rider_id and planned.slot_type = position.slot_type
    where p_item_ids is null
      or equipped.equipment_item_id = any(p_item_ids)
      or planned.equipment_item_id = any(p_item_ids)
  ), stage_usage as materialized (
    select resolved.stage_id, resolved.equipment_item_id,
      sum(resolved.permanent_quantity)::integer as permanent_quantity,
      greatest(0, sum(resolved.extra_quantity))::integer as extra_quantity
    from (
      select stage_id, permanent_item as equipment_item_id, 1 as permanent_quantity, -1 as extra_quantity
      from stage_slots
      union all
      select stage_id, planned_item, 0, 1 from stage_slots
    ) resolved
    join public.equipment_catalog_items item on item.id = resolved.equipment_item_id
      and item.acquisition_channel <> 'equipment_partner'
    where p_item_ids is null or resolved.equipment_item_id = any(p_item_ids)
    group by resolved.stage_id, resolved.equipment_item_id
  ), slot_demand as (
    select demand.season_day_id, demand.day_slot, demand.equipment_item_id,
      sum(demand.quantity)::integer as required
    from (
      select slots.season_day_id, slots.day_slot, committed.equipment_item_id, committed.quantity
      from slots cross join committed
      union all
      select stage.season_day_id, stage.day_slot, usage.equipment_item_id, usage.extra_quantity
      from stage_usage usage join eligible_stages stage on stage.id = usage.stage_id
      where usage.extra_quantity > 0
    ) demand
    group by demand.season_day_id, demand.day_slot, demand.equipment_item_id
  )
  select target.id, demand.equipment_item_id,
    greatest(0, demand.required - coalesce(usage.permanent_quantity, 0) - coalesce(usage.extra_quantity, 0)),
    demand.required
  from targets target
  join slot_demand demand using (season_day_id, day_slot)
  left join stage_usage usage on usage.stage_id = target.id and usage.equipment_item_id = demand.equipment_item_id;
$$;

create function private.assert_race_equipment_slot_stock(
  p_team_season_id uuid,
  p_stage_ids uuid[],
  p_item_ids uuid[] default null
)
returns void
language plpgsql set search_path = ''
as $$
declare v_conflict record;
begin
  if cardinality(p_stage_ids) = 0 or cardinality(p_item_ids) = 0 then return; end if;

  select item.name, usage.required_quantity, coalesce(inventory.quantity, 0) as owned,
    to_char(stage.departure_at at time zone 'Europe/Paris', 'DD/MM "à" HH24:MI') as departure
  into v_conflict
  from private.get_race_equipment_slot_usage(p_team_season_id, p_stage_ids, p_item_ids) usage
  join public.stages stage on stage.id = usage.stage_id
  join public.equipment_catalog_items item on item.id = usage.equipment_item_id
  left join public.team_equipment_inventory inventory on inventory.team_season_id = p_team_season_id
    and inventory.equipment_item_id = usage.equipment_item_id
  where usage.required_quantity > coalesce(inventory.quantity, 0)
  order by stage.departure_at, item.name, stage.id, item.id
  limit 1;
  if found then
    raise exception 'Stock insuffisant pour % le % : % exemplaires nécessaires sur ce créneau, % en stock.',
      v_conflict.name, v_conflict.departure, v_conflict.required_quantity, v_conflict.owned;
  end if;
end;
$$;

create function public.get_current_team_race_equipment_reservations(p_stage_ids uuid[])
returns jsonb
language plpgsql stable security definer set search_path = '' set statement_timeout = '3s'
as $$
declare v_team_season_id uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentification requise.';
  end if;
  if p_stage_ids is null or cardinality(p_stage_ids) > 128 then
    raise exception 'La liste des étapes à vérifier est invalide.';
  end if;
  select team.id into v_team_season_id
  from public.sporting_directors director
  join public.team_manager_assignments assignment on assignment.sporting_director_id = director.id
    and assignment.status = 'active' and assignment.role = 'general_manager'
  join public.team_seasons team on team.team_id = assignment.team_id
  join public.seasons season on season.id = team.season_id and season.status = 'active'
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1;
  if v_team_season_id is null or cardinality(p_stage_ids) = 0 then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'stage_id', usage.stage_id, 'equipment_item_id', usage.equipment_item_id,
      'reserved_quantity', usage.reserved_quantity
    )), '[]'::jsonb)
    from private.get_race_equipment_slot_usage(v_team_season_id, p_stage_ids) usage
    where usage.reserved_quantity > 0
  );
end;
$$;

revoke all on function private.get_race_equipment_slot_usage(uuid, uuid[], uuid[]) from public, anon, authenticated, service_role;
revoke all on function private.assert_race_equipment_slot_stock(uuid, uuid[], uuid[]) from public, anon, authenticated, service_role;
revoke all on function public.get_current_team_race_equipment_reservations(uuid[]) from public, anon;
grant execute on function public.get_current_team_race_equipment_reservations(uuid[]) to authenticated;

-- Reuse the team-level lock already shared by sales and equipment writes.
-- Check the final plans together, including each editable stage of a tour.
do $migration$
declare
  v_definition text;
  v_return text := '  return cardinality(v_target_stage_ids);';
begin
  v_definition := pg_get_functiondef('public.save_current_team_race_equipment_plan(uuid,uuid,jsonb,boolean)'::regprocedure);
  if position('for update of team_season' in lower(v_definition)) = 0
    or length(v_definition) - length(replace(v_definition, v_return, '')) <> length(v_return)
  then raise exception 'Validation du montage de course inattendue.'; end if;
  execute replace(v_definition, v_return,
    '  perform private.assert_race_equipment_slot_stock(v_context.team_season_id, v_target_stage_ids);' || chr(10) || v_return);

  v_return := '  return v_assignment_count;';
  v_definition := pg_get_functiondef('public.save_current_team_equipment_assignments(jsonb)'::regprocedure);
  if position('for update of team_season' in lower(v_definition)) = 0
    or length(v_definition) - length(replace(v_definition, v_return, '')) <> length(v_return)
  then raise exception 'Validation du montage permanent inattendue.'; end if;
  execute replace(v_definition, v_return, $check$  perform private.assert_race_equipment_slot_stock(
    v_context.team_season_id, null, array(
      select distinct (line.value->>'equipmentItemId')::uuid
      from jsonb_array_elements(p_assignments) line(value)
      where line.value->>'equipmentItemId' is not null
    )
  );
$check$ || v_return);
end;
$migration$;

-- Bulk resale can adjust plans within the same transaction. Read the final
-- quantity and plans, after any compatible adjustments have been applied.
create function private.enforce_race_equipment_stock_after_inventory_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.quantity >= old.quantity then return null; end if;
  perform private.assert_race_equipment_slot_stock(old.team_season_id, null, array[old.equipment_item_id]);
  return null;
end;
$$;
revoke all on function private.enforce_race_equipment_stock_after_inventory_change() from public, anon, authenticated, service_role;

create constraint trigger enforce_race_equipment_slot_stock_on_inventory
after update of quantity or delete on public.team_equipment_inventory
deferrable initially deferred for each row
execute function private.enforce_race_equipment_stock_after_inventory_change();

notify pgrst, 'reload schema';
commit;
