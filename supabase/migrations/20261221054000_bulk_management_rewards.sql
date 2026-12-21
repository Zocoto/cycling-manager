begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Only the authenticated entry points below run as the owner. The two-argument
-- RPCs remain available for older clients until their open forms are replaced.
create function private.apply_management_reward_batch(
  p_inventory_id uuid, p_target_id uuid, p_quantity integer, p_expected_remaining integer, p_staff boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  ctx record;
  reward_key_used text;
  reward_name text;
  days_per_item integer;
  old_value integer;
  new_value integer;
  days_removed integer;
  member_id uuid;
  member_name text;
  gift_ids uuid[];
  needed integer;
  stock record;
  result jsonb;
  game_day integer;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Vous devez être connecté.';
  end if;
  if p_inventory_id is null or p_target_id is null or p_quantity is null or p_quantity not between 1 and 1000
    or (p_quantity > 1 and p_expected_remaining is null) then
    raise exception 'Sélectionnez un objet, une cible et une quantité valides.';
  end if;

  -- Same day as get_current_management_reward_targets. Never run global
  -- settlement in the redemption path. Keep the season stable through commit.
  select d.id as director_id, a.team_id, ts.id as team_season_id, s.game_year, s.current_day_number
  into ctx
  from public.sporting_directors d
  join public.team_manager_assignments a on a.sporting_director_id=d.id
    and a.role='general_manager' and a.status='active'
  join public.seasons s on s.status='active'
  join public.team_seasons ts on ts.team_id=a.team_id and ts.season_id=s.id and ts.status in ('planned','active')
  where d.auth_user_id=auth.uid() and d.status='active'
  limit 1 for share of d,a,s,ts nowait;
  if not found then raise exception 'Aucune équipe active ne correspond au Directeur Sportif.'; end if;

  -- A card is anchored to a real daily gift or an owned catalog item. Resolve
  -- the strength server-side, with the same strict equivalences as the UI.
  select private.inventory_consumable_equivalence('daily_reward', c.reward_key, c.effect_kind, c.effect_payload), c.name
    into reward_key_used, reward_name
  from public.daily_reward_inventory g
  join public.daily_reward_catalog c on c.reward_key=g.reward_key and c.is_active
  where g.id=p_inventory_id and g.sporting_director_id=ctx.director_id and g.team_season_id=ctx.team_season_id
    and g.status='available' and g.expires_after_game_year >= ctx.game_year
  for update of g nowait;
  if not found then
    select private.inventory_consumable_equivalence('item', c.item_key, c.category, c.effect_payload), c.name
      into reward_key_used, reward_name
    from public.team_item_inventory i
    join public.inventory_catalog_items c on c.id=i.inventory_item_id and c.status='active' and c.is_consumable
    where i.team_season_id=ctx.team_season_id and i.inventory_item_id=p_inventory_id and i.quantity>0
    for update of i nowait;
  end if;
  if reward_key_used is null or (p_staff and reward_key_used <> 'staff-expertise-badge')
    or (not p_staff and reward_key_used not in ('construction-square','precision-architect-tee')) then
    raise exception 'Cet objet n’est plus disponible pour cette action.';
  end if;

  if p_staff then
    select m.level, m.id, concat_ws(' ',m.first_name,m.last_name) into old_value, member_id, member_name
    from public.staff_contracts c join public.staff_members m on m.id=c.staff_member_id
    where c.id=p_target_id and c.team_id=ctx.team_id and c.status='active'
    for update of c,m nowait;
    if not found then raise exception 'Ce membre ne fait plus partie de votre staff actif.'; end if;
    if p_quantity > 5-old_value then
      raise exception 'Le niveau du staff ne peut pas dépasser 5 étoiles.';
    end if;
    new_value := old_value + p_quantity;
  else
    game_day := private.game_season_day_base(ctx.game_year) + coalesce(ctx.current_day_number,1) - 1;
    select p.completes_game_day_index - game_day into old_value
    from public.infrastructure_projects p
    where p.id=p_target_id and p.team_id=ctx.team_id and p.status='active'
    for update of p nowait;
    if not found then raise exception 'Ce chantier n’est plus actif.'; end if;
    days_per_item := case reward_key_used when 'construction-square' then 2 else 7 end;
    if old_value <= 1 or p_quantity > ceil((old_value-1)::numeric / days_per_item) then
      raise exception 'Quantité trop élevée pour ce chantier. Il doit rester au moins un jour de construction.';
    end if;
    days_removed := least(old_value-1, days_per_item*p_quantity);
    new_value := old_value - days_removed;
  end if;
  -- Remaining days or level is a per-target precondition. A stale form or
  -- duplicate submit cannot spend a second batch on a changed target.
  if p_expected_remaining is not null and old_value is distinct from p_expected_remaining then
    raise exception 'La situation a changé depuis votre sélection. Actualisez la page.';
  end if;

  -- Lock a bounded set of daily units first, then the one ordinary stack.
  -- Validate the complete quantity before applying either effect or debit.
  gift_ids := array(
    select g.id
    from public.daily_reward_inventory g
    join public.daily_reward_catalog c on c.reward_key=g.reward_key and c.is_active
    where g.sporting_director_id=ctx.director_id and g.team_season_id=ctx.team_season_id
      and g.status='available' and g.expires_after_game_year >= ctx.game_year
      and g.reward_key=reward_key_used
      and private.inventory_consumable_equivalence('daily_reward', c.reward_key, c.effect_kind, c.effect_payload)=reward_key_used
    order by (g.id=p_inventory_id) desc, g.expires_after_game_year, g.acquired_at, g.id
    limit p_quantity for update of g nowait
  );
  needed := p_quantity - cardinality(gift_ids);
  if needed>0 then
    select i.id, i.quantity into stock from public.team_item_inventory i
    join public.inventory_catalog_items c on c.id=i.inventory_item_id and c.status='active' and c.is_consumable
    where i.team_season_id=ctx.team_season_id and c.item_key=reward_key_used
      and private.inventory_consumable_equivalence('item', c.item_key, c.category, c.effect_payload)=reward_key_used
    for update of i nowait;
    if not found or stock.quantity < needed then
      raise exception 'Stock insuffisant pour la quantité choisie.';
    end if;
    if stock.quantity=needed then
      delete from public.team_item_inventory where id=stock.id;
    else
      update public.team_item_inventory set quantity=quantity-needed, updated_at=now() where id=stock.id;
    end if;
  end if;

  if p_staff then
    update public.staff_members set level=new_value where id=member_id;
    result := jsonb_build_object('staffContractId',p_target_id,'staffMemberId',member_id,
      'previousLevel',old_value,'newLevel',new_value,
      'message',format('%s × %s · %s passe de %s à %s ★.',reward_name,p_quantity,member_name,old_value,new_value));
  else
    update public.infrastructure_projects
    set final_duration_days=final_duration_days-days_removed,
        completes_game_day_index=completes_game_day_index-days_removed, updated_at=now()
    where id=p_target_id;
    result := jsonb_build_object('projectId',p_target_id,'daysRemoved',days_removed,'remainingDays',new_value,
      'message',format('%s × %s · %s %s · %s %s',reward_name,p_quantity,
        days_removed,case when days_removed=1 then 'jour gagné' else 'jours gagnés' end,
        new_value,case when new_value=1 then 'jour restant' else 'jours restants' end));
  end if;

  -- Keep per-unit history truthful even when the last tool removes fewer days.
  if cardinality(gift_ids)>0 then
    update public.daily_reward_inventory g
    set status='used', used_at=now(), usage_payload=case when p_staff then
      jsonb_build_object('staffContractId',p_target_id,'staffMemberId',member_id,
        'previousLevel',old_value+u.pos-1,'newLevel',old_value+u.pos)
    else jsonb_build_object('projectId',p_target_id,
      'daysRemoved',least(days_per_item,days_removed-(u.pos-1)*days_per_item)) end
    from unnest(gift_ids) with ordinality as u(id,pos)
    where g.id=u.id;
  end if;
  return result || jsonb_build_object('inventoryId',p_inventory_id,'quantityApplied',p_quantity);
exception when lock_not_available then
  raise exception 'Une opération est déjà en cours. Réessayez dans quelques secondes.' using errcode='55P03';
end;
$$;
revoke all on function private.apply_management_reward_batch(uuid,uuid,integer,integer,boolean)
  from public, anon, authenticated, service_role;

create function public.redeem_construction_time_reward(
  p_inventory_id uuid, p_project_id uuid, p_quantity integer, p_expected_remaining integer
) returns jsonb language sql security definer set search_path = '' set lock_timeout = '1s' set statement_timeout = '5s'
as $$ select private.apply_management_reward_batch(p_inventory_id,p_project_id,p_quantity,p_expected_remaining,false); $$;
create function public.redeem_staff_level_boost_reward(
  p_inventory_id uuid, p_staff_contract_id uuid, p_quantity integer, p_expected_remaining integer
) returns jsonb language sql security definer set search_path = '' set lock_timeout = '1s' set statement_timeout = '5s'
as $$ select private.apply_management_reward_batch(p_inventory_id,p_staff_contract_id,p_quantity,p_expected_remaining,true); $$;
revoke all on function public.redeem_construction_time_reward(uuid,uuid,integer,integer),
  public.redeem_staff_level_boost_reward(uuid,uuid,integer,integer) from public, anon, service_role;
grant execute on function public.redeem_construction_time_reward(uuid,uuid,integer,integer),
  public.redeem_staff_level_boost_reward(uuid,uuid,integer,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
