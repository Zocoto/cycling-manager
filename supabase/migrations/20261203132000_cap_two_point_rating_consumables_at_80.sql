begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- The callers already hold the active rating lock. Lock the other affected
-- snapshots before checking room for the full gain, including the planned season.
create function private.assert_two_point_rating_consumable_fits(p_rider_id uuid, p_rating_key text)
returns void
language plpgsql
set search_path = ''
as $rating_guard$
declare
  v_highest_rating integer;
begin
  execute format(
    'select max(snapshot.value) from (
       select rating.%I as value
       from public.rider_season_ratings as rating
       join public.seasons as season on season.id = rating.season_id
       where rating.rider_id = $1 and season.status in (''active'', ''planned'')
       order by rating.season_id
       for update of rating
     ) as snapshot',
    p_rating_key
  ) into v_highest_rating using p_rider_id;

  if v_highest_rating + 2 > 80 then
    raise exception 'Un bonus de +2 exige une statistique native de 78 ou moins et ne peut pas dépasser 80.';
  end if;
end;
$rating_guard$;

revoke all on function private.assert_two_point_rating_consumable_fits(uuid,text)
  from public, anon, authenticated;

do $two_point_caps$
declare
  v_definition text;
  v_inventory_anchor constant text := '    if v_current_value >= 90 then';
  v_daily_anchor constant text := '    if v_rating_before >= 90 then';
  v_inventory_guard constant text := $guard$    if v_rating_bonus = 2 then
      perform private.assert_two_point_rating_consumable_fits(p_rider_id, v_rating_key);
    end if;

$guard$;
  v_daily_guard constant text := $guard$    if v_amount = 2 then
      perform private.assert_two_point_rating_consumable_fits(p_rider_id, p_rating_key);
    end if;

$guard$;
begin
  v_definition := replace(pg_get_functiondef(
    'public.use_current_team_inventory_item(uuid,uuid)'::regprocedure
  ), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_inventory_anchor, '')) <> length(v_inventory_anchor) then
    raise exception 'Unexpected inventory rating redemption definition.';
  end if;
  execute replace(v_definition, v_inventory_anchor, v_inventory_guard || v_inventory_anchor);

  v_definition := replace(pg_get_functiondef(
    'public.redeem_current_daily_reward_without_high_performance_cap(uuid,uuid,text,text,uuid)'::regprocedure
  ), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_daily_anchor, '')) <> length(v_daily_anchor) then
    raise exception 'Unexpected daily rating redemption definition.';
  end if;
  execute replace(v_definition, v_daily_anchor, v_daily_guard || v_daily_anchor);

  update public.inventory_catalog_items
  set effect_summary = '+2 SPR au coureur sélectionné · maximum 80'
  where item_key = 'sprint-masterclass'
    and category = 'rating_boost' and is_consumable
    and effect_payload = '{"ratingKey":"sprint","ratingBonus":2}'::jsonb
    and effect_summary = '+2 SPR au coureur sélectionné.';
  if not found then
    raise exception 'Unexpected Sprint Masterclass catalog entry.';
  end if;
end;
$two_point_caps$;

notify pgrst, 'reload schema';
commit;
