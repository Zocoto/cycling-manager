begin;
set local lock_timeout = '500ms';
set local statement_timeout = '10s';

-- Purchased lights are a direct community contribution, never an inventory
-- item or a fabricated run. Existing lights and rewards keep their values.
alter table public.christmas_wallets
  add column purchased_lights integer not null default 0,
  add constraint christmas_wallets_purchased_lights_valid
    check (purchased_lights >= 0 and purchased_lights <= personal_lights);

-- Patch only the new action. Other shop changes, including withdrawn rewards,
-- remain exactly as installed when this migration runs.
do $purchase$
declare
  v_definition text := replace(pg_get_functiondef('public.christmas_action(uuid,uuid,text,jsonb)'::regprocedure), E'\r\n', E'\n');
  v_anchor constant text := ' elsif p_kind=''buy''then';
  v_branch constant text := $branch$
 elsif p_kind='buy-lights'then
  if jsonb_typeof(p_payload->'quantity') is distinct from 'number'
    or (p_payload->>'quantity') !~ '^[1-9][0-9]{0,4}$'
    or (select count(*) from jsonb_object_keys(p_payload)) <> 1 then
   raise exception 'Quantité de lumières invalide.';
  end if;
  v_quantity := (p_payload->>'quantity')::integer;
  if v_quantity > 10000 then raise exception 'Quantité de lumières invalide.'; end if;
  perform private.christmas_credit(p_auth_user_id,'buy-lights:'||p_request_id,-v_quantity);
  update public.christmas_wallets
    set personal_lights=personal_lights+v_quantity,
        purchased_lights=purchased_lights+v_quantity
    where edition_id=v_edition.id and user_id=p_auth_user_id;
  update public.christmas_editions
    set total_lights=total_lights+v_quantity,
        participants=participants+case when v_wallet.personal_lights=0 then 1 else 0 end
    where id=v_edition.id;
  v_result := jsonb_build_object('message','Lumières ajoutées au sapin.',
    'quantity',v_quantity,'lights',v_quantity,'cost',v_quantity);
$branch$;
begin
  if position('''buy-lights''' in v_definition) > 0
    or length(v_definition)-length(replace(v_definition,v_anchor,'')) <> length(v_anchor)
    or position('for update;' in v_definition) = 0
    or position('v_request.fingerprint<>md5(p_payload::text)' in v_definition) = 0
    or position('v_now>=v_edition.ends_at' in v_definition) = 0 then
    raise exception 'Unexpected Christmas action definition; review required.';
  end if;
  execute replace(v_definition,v_anchor,v_branch||v_anchor);
end;
$purchase$;

do $state$
declare
  v_definition text := replace(pg_get_functiondef('public.get_current_christmas_state()'::regprocedure), E'\r\n', E'\n');
  v_anchor constant text := '''personalLights'',coalesce(v_wallet.personal_lights,0)';
begin
  if position('''purchasedLights''' in v_definition) > 0
    or length(v_definition)-length(replace(v_definition,v_anchor,'')) <> length(v_anchor) then
    raise exception 'Unexpected Christmas state definition; review required.';
  end if;
  execute replace(v_definition,v_anchor,
    '''purchasedLights'',coalesce(v_wallet.purchased_lights,0),'||v_anchor);
end;
$state$;

comment on column public.christmas_wallets.purchased_lights is
  'Lights bought at one Grelot per light. Included in personal_lights and the shared tree; separate from all run scores and rewards.';

notify pgrst, 'reload schema';
commit;
