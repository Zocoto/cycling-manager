begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';

-- These rewards are consumed in their own inventories. Read the remaining
-- units from those inventories so the village never creates a second stock.
create function private.christmas_delivered_inventory(p_edition text, p_user uuid)
returns jsonb language sql stable set search_path = '' as $$
  with available_items as (
    select g.item_id
    from public.christmas_grants g
    join public.daily_reward_inventory i on i.source_christmas_grant_id = g.id
    join public.sporting_directors d on d.id = i.sporting_director_id
    join public.daily_reward_catalog c on c.reward_key = i.reward_key and c.is_active
    where g.edition_id = p_edition and g.user_id = p_user and g.delivered_at is not null
      and d.auth_user_id = p_user and d.status = 'active' and i.status = 'available'
      and i.expires_after_game_year >= (select max(s.game_year) from public.seasons s where s.status = 'active')

    union all

    select g.item_id
    from public.christmas_grants g
    join public.christmas_catalog c on c.id = g.item_id and c.effect->'delivery'->>'kind' = 'collector_booster'
    join public.sporting_directors d on d.auth_user_id = p_user and d.status = 'active'
    cross join lateral generate_series(1, g.quantity) as unit(number)
    join public.cyclo_stickers_boosters b on b.sporting_director_id = d.id
      and b.acquisition_source = g.edition_id and b.source_reference = g.source || ':' || unit.number
    where g.edition_id = p_edition and g.user_id = p_user and g.delivered_at is not null
      and b.opened_at is null
  )
  select coalesce(jsonb_object_agg(item_id, quantity), '{}'::jsonb)
  from (select item_id, count(*) as quantity from available_items group by item_id) counts;
$$;

revoke all on function private.christmas_delivered_inventory(text, uuid) from public, anon, authenticated;

do $state$
declare
  definition text := pg_get_functiondef('public.get_current_christmas_state()'::regprocedure);
  anchor constant text := '''quantities'',coalesce(v_wallet.inventory,''{}'')';
begin
  if position('''deliveredInventory''' in definition) > 0
    or length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'Unexpected Christmas state definition.';
  end if;
  execute replace(definition, anchor,
    '''deliveredInventory'',private.christmas_delivered_inventory(v_edition.id,v_user),' || anchor);
end;
$state$;

notify pgrst, 'reload schema';
commit;
