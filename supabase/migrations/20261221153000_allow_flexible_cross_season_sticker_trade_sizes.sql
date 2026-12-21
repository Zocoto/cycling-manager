begin;
set local application_name = 'sticker-open-trades-install';
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- The two CHECK constraints and the search, proposal and response RPCs all
-- use this normalizer. Size an offer by available duplicates on each side.
-- Only the optional search filter passes an explicit limit (100).
create or replace function private.cyclo_stickers_normalize_items(
  p_items jsonb,
  p_maximum integer default null,
  p_allow_empty boolean default false
)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_item jsonb;
  v_result jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Vignettes d’échange invalides.';
  end if;
  if (p_maximum is not null and jsonb_array_length(p_items) > p_maximum)
    or (not p_allow_empty and jsonb_array_length(p_items) = 0) then
    raise exception 'Vignettes d’échange invalides.';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object'
      or jsonb_typeof(v_item->'editionId') is distinct from 'string'
      or (v_item->>'editionId') !~ '^[a-z0-9][a-z0-9_-]{2,100}$'
      or jsonb_typeof(v_item->'cardNumber') is distinct from 'number'
      or (v_item->>'cardNumber') !~ '^[1-9][0-9]{0,4}$'
      or (v_item->>'cardNumber')::integer > 32767 then
      raise exception 'Vignettes d’échange invalides.';
    end if;
  end loop;

  -- Keep multiplicity for the per-card stock checks and stable ordering for
  -- idempotent proposals and exact recipient consent.
  select coalesce(jsonb_agg(jsonb_build_object(
    'editionId', value->>'editionId', 'cardNumber', (value->>'cardNumber')::integer
  ) order by value->>'editionId', (value->>'cardNumber')::integer), '[]'::jsonb)
    into v_result
  from jsonb_array_elements(p_items);
  return v_result;
end;
$$;

revoke all on function private.cyclo_stickers_normalize_items(jsonb, integer, boolean)
  from public, anon, authenticated, service_role;

commit;
