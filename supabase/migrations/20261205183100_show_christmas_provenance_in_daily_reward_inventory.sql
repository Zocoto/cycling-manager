begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';

-- Extend the existing inventory rows without a second query or any change to
-- redemption order. The overview already scopes to the signed-in director.
do $overview$
declare
  v_definition text;
  v_anchor constant text := '''expiresAfterGameYear'', inventory.expires_after_game_year';
begin
  select pg_get_functiondef('public.get_current_daily_reward_overview()'::regprocedure)
  into v_definition;

  if position('''christmasQuantity''' in v_definition) > 0 then return; end if;
  if (length(v_definition) - length(replace(v_definition, v_anchor, ''))) <> length(v_anchor) then
    raise exception 'Unexpected daily reward inventory payload.';
  end if;

  execute replace(
    v_definition,
    v_anchor,
    v_anchor || E',\n    ''christmasQuantity'', (inventory.source_christmas_grant_id is not null)::integer'
  );
end;
$overview$;

commit;
