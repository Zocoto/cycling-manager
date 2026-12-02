begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Retire only new purchases. The original item remains usable by its owners
-- and the free Advent reward on day 17 retains the same delivery contract.
do $$
declare
  v_item public.christmas_catalog%rowtype;
begin
  select * into v_item from public.christmas_catalog
  where id = 'hotte-doublons' for update;
  if not found or v_item.category <> 'collection'
    or v_item.effect->>'useKind' is distinct from 'silver-trade' then
    raise exception 'Unexpected Christmas sticker exchange item; retirement cancelled.';
  end if;

  update public.christmas_catalog
  set price = null,
    source = 'avent',
    effect = (effect - 'price') || jsonb_build_object('source', 'avent')
  where id = 'hotte-doublons';
end;
$$;

commit;
