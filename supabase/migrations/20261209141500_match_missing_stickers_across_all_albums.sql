begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

create or replace function public.search_cyclo_stickers_cross_season_matches(
  p_give jsonb,
  p_wanted jsonb,
  p_query text,
  p_limit integer
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_director uuid := private.current_cyclo_stickers_director();
  v_give jsonb;
  v_wanted jsonb;
  v_edition text;
  v_query text := lower(btrim(coalesce(p_query, '')));
  v_result jsonb;
begin
  v_give := private.cyclo_stickers_normalize_items(p_give);
  v_wanted := private.cyclo_stickers_normalize_items(coalesce(p_wanted, '[]'::jsonb), 100, true);
  if char_length(coalesce(p_query, '')) > 80 then
    raise exception 'Recherche invalide.';
  end if;

  for v_edition in
    select distinct item->>'editionId' from jsonb_array_elements(v_give || v_wanted) item
  loop
    perform private.require_cyclo_stickers_edition(v_edition);
  end loop;

  if exists (
    select 1 from jsonb_array_elements(v_give || v_wanted) item
    where not exists (
      select 1 from public.cyclo_stickers_cards card
      where card.edition_id = item->>'editionId' and card.card_number = (item->>'cardNumber')::integer
    )
  ) then
    raise exception 'Recherche invalide.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(v_give) item
      left join public.cyclo_stickers_card_inventory stock
        on stock.edition_id = item->>'editionId' and stock.card_number = (item->>'cardNumber')::integer
        and stock.sporting_director_id = v_director
    group by item->>'editionId', (item->>'cardNumber')::integer, stock.quantity
    having count(*) > coalesce(stock.quantity - 1, 0)
      - private.cyclo_stickers_active_reservations(item->>'editionId', v_director, (item->>'cardNumber')::integer)
  ) then
    raise exception 'Exemplaires proposés indisponibles ou collés.';
  end if;

  with offered as materialized (
    select distinct item->>'editionId' as edition_id, (item->>'cardNumber')::integer as card_number
    from jsonb_array_elements(v_give) item
  ), compatible_collectors as materialized (
    select director.id, director.display_name
    from public.sporting_directors director
    where director.id <> v_director and director.status = 'active' and director.auth_user_id is not null
      and strpos(lower(director.display_name), v_query) > 0
      and not exists (
        select 1 from offered
          join public.cyclo_stickers_card_inventory owned using (edition_id, card_number)
        where owned.sporting_director_id = director.id and owned.quantity > 0
      )
  ), wanted as materialized (
    select card.edition_id, card.card_number, edition.source_season
    from public.cyclo_stickers_cards card
      join private.cyclo_stickers_public_editions() edition on edition.edition_id = card.edition_id
    where (v_wanted = '[]'::jsonb or exists (
      select 1 from jsonb_array_elements(v_wanted) item
      where item->>'editionId' = card.edition_id and (item->>'cardNumber')::integer = card.card_number
    )) and not exists (
      select 1 from public.cyclo_stickers_card_inventory owned
      where owned.edition_id = card.edition_id and owned.card_number = card.card_number
        and owned.sporting_director_id = v_director and owned.quantity > 0
    )
  ), stock as materialized (
    select inventory.sporting_director_id as director_id, wanted.edition_id, wanted.card_number, wanted.source_season,
      inventory.quantity - 1 - case when inventory.reserved = 0 then 0
        else private.cyclo_stickers_active_reservations(inventory.edition_id, inventory.sporting_director_id, inventory.card_number)
      end as quantity
    from wanted
      join public.cyclo_stickers_card_inventory inventory using (edition_id, card_number)
      join compatible_collectors collector on collector.id = inventory.sporting_director_id
    where inventory.quantity > 1
  ), matches as materialized (
    select collector.id, collector.display_name, count(*)::integer as card_count
    from stock
      join compatible_collectors collector on collector.id = stock.director_id
    where stock.quantity > 0
    group by collector.id, collector.display_name
    order by card_count desc, collector.display_name, collector.id
    limit greatest(1, least(20, coalesce(p_limit, 20)))
  ), cards_by_collector as (
    select stock.director_id, jsonb_agg(jsonb_build_object(
      'editionId', stock.edition_id, 'cardNumber', stock.card_number,
      'sourceSeason', stock.source_season, 'quantity', stock.quantity
    ) order by stock.source_season desc, stock.card_number) as cards
    from matches join stock on stock.director_id = matches.id and stock.quantity > 0
    group by stock.director_id
  ), wanted_offer_cards as (
    select private.cyclo_stickers_item_refs(jsonb_agg(jsonb_build_object(
      'editionId', offered.edition_id, 'cardNumber', offered.card_number
    ))) as items
    from offered
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'directorId', matches.id, 'displayName', matches.display_name,
    'wantedOfferCards', wanted_offer_cards.items, 'availableCards', cards_by_collector.cards
  ) order by matches.card_count desc, matches.display_name, matches.id), '[]'::jsonb) into v_result
  from matches
    join cards_by_collector on cards_by_collector.director_id = matches.id
    cross join wanted_offer_cards;

  return v_result;
end;
$$;

notify pgrst, 'reload schema';
commit;
