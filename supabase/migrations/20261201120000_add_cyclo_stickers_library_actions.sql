begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- A separate read contract lets a deployed shelf with a strict JSON schema
-- continue using the original library RPC during the application rollout.
create function public.get_current_cyclo_stickers_library_actions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with identity as materialized (
    select private.current_cyclo_stickers_director() as director_id
  ), library as materialized (
    select value as summary, value->>'editionId' as edition_id
    from jsonb_array_elements(public.get_current_cyclo_stickers_library())
  ), reserved_cards as (
    select offer.edition_id, card.number as card_number
    from identity
    join public.cyclo_stickers_trade_offers offer on offer.from_director_id = identity.director_id
    cross join lateral unnest(offer.give_cards) as card(number)
    where offer.status = 'pending' and offer.expires_at > now()
    union all
    select item.value->>'editionId', (item.value->>'cardNumber')::integer
    from identity
    join public.cyclo_stickers_cross_trade_offers offer on offer.from_director_id = identity.director_id
    cross join lateral jsonb_array_elements(offer.give_items) as item(value)
    where offer.status = 'pending' and offer.expires_at > now()
  ), reservations as (
    select edition_id, card_number, count(*)::integer as held
    from reserved_cards
    group by edition_id, card_number
  ), actions as (
    select stock.edition_id,
      count(*) filter (where not stock.pasted and stock.quantity > coalesce(reservations.held, 0))::integer as ready_to_paste,
      sum(greatest(stock.quantity - 1 - coalesce(reservations.held, 0), 0))::integer as tradable_duplicates
    from identity
    join public.cyclo_stickers_card_inventory stock on stock.sporting_director_id = identity.director_id
    join library on library.edition_id = stock.edition_id
    left join reservations on reservations.edition_id = stock.edition_id and reservations.card_number = stock.card_number
    where stock.quantity > 0
    group by stock.edition_id
  )
  select coalesce(jsonb_agg(library.summary || jsonb_build_object(
    'readyToPasteCount', coalesce(actions.ready_to_paste, 0),
    'tradableDuplicateCount', coalesce(actions.tradable_duplicates, 0)
  ) order by (library.summary->>'sourceSeason')::integer desc, library.edition_id), '[]'::jsonb)
  from library
  left join actions on actions.edition_id = library.edition_id;
$$;

revoke all on function public.get_current_cyclo_stickers_library_actions() from public, anon, authenticated;
grant execute on function public.get_current_cyclo_stickers_library_actions() to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
