begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Batch redemptions call these single-item functions inside the same
-- transaction. An exception rolls back every prior use in the batch.
do $inventory_rating_cap$
declare
  v_definition text;
  v_previous_check constant text := $old$    if v_current_value >= 100 then
      raise exception 'Cette statistique est déjà au maximum pour ce coureur.';
    end if;

    if v_current_value + v_rating_bonus > 100 then
      raise exception 'Cette statistique est trop élevée pour appliquer entièrement ce module.';
    end if;

    v_applied_rating_bonus := v_rating_bonus;$old$;
  v_new_check constant text := $new$    if v_current_value >= 90 then
      raise exception 'Ce consommable ne peut pas porter une statistique native au-delà de 90.';
    end if;

    v_applied_rating_bonus := least(v_rating_bonus, 90 - v_current_value);$new$;
  v_previous_write constant text := $old$       set %1$I = least(100, rating.%1$I + $1),
           updated_at = now()
       where rating.rider_id = $2$old$;
  v_new_write constant text := $new$       set %1$I = least(90, rating.%1$I + $1),
           updated_at = now()
       where rating.rider_id = $2
         and rating.%1$I < 90$new$;
begin
  v_definition := replace(pg_get_functiondef(
    'public.use_current_team_inventory_item(uuid,uuid)'::regprocedure
  ), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_previous_check, '')) <> length(v_previous_check)
    or length(v_definition) - length(replace(v_definition, v_previous_write, '')) <> length(v_previous_write)
  then
    raise exception 'Unexpected inventory rating redemption definition.';
  end if;
  execute replace(replace(v_definition, v_previous_check, v_new_check), v_previous_write, v_new_write);
end;
$inventory_rating_cap$;

-- Patch only the shared daily rating branch. The existing high-performance
-- cell wrapper keeps its stricter limit and the other reward effects stay intact.
do $daily_rating_cap$
declare
  v_definition text;
  v_declaration constant text := '  v_scope text;';
  v_new_declarations constant text := $decl$  v_scope text;
  v_rating_before integer;
  v_highest_rating integer;
  v_cell_maximum integer;$decl$;
  v_previous_write constant text := $old$    execute format(
      'update public.rider_season_ratings as rating set %1$I = least(100, rating.%1$I + $1), updated_at = now() where rating.rider_id = $2 and exists (select 1 from public.seasons as season where season.id = rating.season_id and season.status in (''active'',''planned''))',
      p_rating_key
    ) using v_amount, p_rider_id;$old$;
  v_new_write constant text := $new$    -- Lock the active rating before deciding whether there is room for a gain.
    execute format(
      'select rating.%I from public.rider_season_ratings as rating
       where rating.rider_id = $1 and rating.season_id = $2 for update',
      p_rating_key
    ) into v_rating_before using p_rider_id, v_context.season_id;

    if v_rating_before is null then
      raise exception 'Les statistiques actuelles de ce coureur sont introuvables.';
    end if;

    -- Recheck the Cellule cap under the rating locks. The public wrapper's
    -- preliminary check can precede another redemption on the same rider.
    if v_reward.reward_key = 'high-performance-cell' then
      v_cell_maximum := greatest(1, least(100, (v_reward.effect_payload ->> 'maximumRating')::integer));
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

      if v_highest_rating + v_amount > v_cell_maximum then
        raise exception 'La Cellule haute performance ne peut être appliquée qu’à une statistique de % ou moins afin de ne pas dépasser %.',
          v_cell_maximum - v_amount, v_cell_maximum;
      end if;
    end if;

    if v_rating_before >= 90 then
      raise exception 'Ce consommable ne peut pas porter une statistique native au-delà de 90.';
    end if;

    v_amount := least(v_amount, 90 - v_rating_before);
    execute format(
      'update public.rider_season_ratings as rating
       set %1$I = least(90, rating.%1$I + $1), updated_at = now()
       where rating.rider_id = $2
         and rating.%1$I < 90
         and exists (
           select 1 from public.seasons as season
           where season.id = rating.season_id and season.status in (''active'', ''planned'')
         )',
      p_rating_key
    ) using v_amount, p_rider_id;$new$;
begin
  v_definition := replace(pg_get_functiondef(
    'public.redeem_current_daily_reward_without_high_performance_cap(uuid,uuid,text,text,uuid)'::regprocedure
  ), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_declaration, '')) <> length(v_declaration)
    or length(v_definition) - length(replace(v_definition, v_previous_write, '')) <> length(v_previous_write)
  then
    raise exception 'Unexpected daily rating redemption definition.';
  end if;
  execute replace(
    replace(v_definition, v_declaration, v_new_declarations),
    v_previous_write, v_new_write
  );
end;
$daily_rating_cap$;

notify pgrst, 'reload schema';
commit;
