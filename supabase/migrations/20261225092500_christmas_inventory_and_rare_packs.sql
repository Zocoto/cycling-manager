begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- One owner-scoped read for the inventory. Keep event-specific goods in
-- their original stock so the village and the inventory cannot diverge.
create function public.get_my_christmas_inventory()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (w.inventory - 'vignette-renne') || jsonb_build_object(
      'gameOpen', e.enabled and now() >= e.starts_at and now() < e.ends_at,
      'packs', (
        select count(*) from public.cyclo_stickers_boosters b
        join public.sporting_directors d on d.id = b.sporting_director_id
        where d.auth_user_id = w.user_id and d.status = 'active'
          and b.opened_at is null and b.acquisition_source in ('christmas-2026', 'christmas-rare')
      ))
    from public.christmas_wallets w
    join public.christmas_editions e on e.id = w.edition_id
    where w.edition_id = 'christmas-2026' and w.user_id = auth.uid()
  ), '{}'::jsonb);
$$;
revoke all on function public.get_my_christmas_inventory() from public, anon, authenticated;
grant execute on function public.get_my_christmas_inventory() to authenticated;

-- The existing opening receipt, ownership check and collection lock also
-- cover the one-card pack. Only its server-side origin selects the odds.
alter table public.cyclo_stickers_openings
  drop constraint cyclo_stickers_openings_card_numbers_check,
  add constraint cyclo_stickers_openings_card_numbers_check check (
    (cardinality(card_numbers) = 2 or (inventory_source = 'login' and cardinality(card_numbers) = 1))
    and array_position(card_numbers, null) is null
  ) not valid;

do $patch$
declare
  item record;
  body text;
begin
  for item in select * from (values
    ('public.open_current_cyclo_stickers_booster(text,text,uuid)',
     'v_i integer; v_source uuid;',
     'v_i integer; v_source uuid; v_rare boolean := false;'),
    ('public.open_current_cyclo_stickers_booster(text,text,uuid)',
     'select source.id into v_source',
     $rare$v_rare := v_pack.acquisition_source = 'christmas-rare';
    select source.id into v_source$rare$),
    ('public.open_current_cyclo_stickers_booster(text,text,uuid)',
     'for v_i in 1..2 loop',
     $draw$if v_rare then
    v_bronze := 0;
    v_silver := 70;
    v_gold := 20;
  end if;
  for v_i in 1..(case when v_rare then 1 else 2 end) loop$draw$),
    ('private.christmas_deliver_reward(uuid,text,text,integer)',
     $old$'christmas-2026',p_source||':'||v_i$old$,
     $new$case when p_item='vignette-renne' then 'christmas-rare' else 'christmas-2026' end,p_source||':'||v_i$new$),
    ('private.christmas_delivered_inventory(text,uuid)',
     $old$b.acquisition_source = g.edition_id$old$,
     $new$b.acquisition_source = case when g.item_id='vignette-renne' then 'christmas-rare' else g.edition_id end$new$)
  ) as patches(signature, previous, replacement) loop
    body := pg_get_functiondef(item.signature::regprocedure);
    if length(body) - length(replace(body, item.previous, '')) <> length(item.previous) then
      raise exception 'Unexpected reward function: %', item.signature;
    end if;
    execute replace(body, item.previous, item.replacement);
  end loop;
end
$patch$;

-- Serialize the switch with purchases and the old village opening path.
lock table public.christmas_wallets in share row exclusive mode;
update public.christmas_catalog
set effect = jsonb_set(effect, '{delivery}', jsonb_build_object(
  'kind', 'collector_booster', 'editionId', 'cyclo-stickers-s5-s4-final-v1'))
where id = 'vignette-renne';

-- The wallet is the authoritative remaining balance. Assign only that
-- many original grant references, newest first, never minting spent units.
do $transfer$
declare
  expected integer;
  transferred integer;
begin
  select coalesce(sum((inventory->>'vignette-renne')::integer), 0) into expected
  from public.christmas_wallets where edition_id='christmas-2026';

  with units as (
    select g.user_id, g.source || ':' || unit.n as reference, g.delivered_at,
      (w.inventory->>'vignette-renne')::integer as remaining,
      row_number() over (partition by g.user_id order by g.delivered_at desc, g.id desc, unit.n desc) as position
    from public.christmas_grants g
    join public.christmas_wallets w using (edition_id, user_id)
    cross join lateral generate_series(1, g.quantity) as unit(n)
    where g.edition_id='christmas-2026' and g.item_id='vignette-renne'
      and g.delivered_at is not null and (w.inventory->>'vignette-renne')::integer > 0
  )
  insert into public.cyclo_stickers_boosters
    (sporting_director_id, collection_season_id, acquisition_source, source_reference, awarded_on, acquired_at)
  select d.id, e.collection_season_id, 'christmas-rare', u.reference,
    (u.delivered_at at time zone 'Europe/Paris')::date, u.delivered_at
  from units u
  join public.sporting_directors d on d.auth_user_id=u.user_id and d.status='active'
  join public.cyclo_stickers_editions e on e.edition_id='cyclo-stickers-s5-s4-final-v1'
  where u.position <= u.remaining;
  get diagnostics transferred = row_count;
  if transferred <> expected then
    raise exception 'Rare pack reconciliation failed: % of %', transferred, expected;
  end if;
  update public.christmas_wallets set inventory = inventory - 'vignette-renne'
  where edition_id='christmas-2026' and inventory ? 'vignette-renne';
end
$transfer$;

notify pgrst, 'reload schema';
commit;
