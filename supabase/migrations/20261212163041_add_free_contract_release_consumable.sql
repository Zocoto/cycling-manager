begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'cyclostratege-free-contract-release-20261212';

-- Reviewed production definitions. Refuse to overwrite a changed dismissal
-- implementation, including its established cleanup and finance triggers.
do $preflight$
begin
  if md5(replace(pg_get_functiondef('public.dismiss_current_team_staff(uuid)'::regprocedure), chr(13), '')) <> 'eeb4677b714c9ff4f52cba8388c2f7fd'
    or md5(replace(pg_get_functiondef('public.dismiss_current_team_rider(uuid)'::regprocedure), chr(13), '')) <> '8a393b9723baa54aaf9fe05e739ca3a6'
    or md5(replace(pg_get_functiondef('public.calculate_rider_dismissal_compensation(uuid,uuid,uuid)'::regprocedure), chr(13), '')) <> 'e86f2693e487c82d6040f1e18e527e6c'
  then
    raise exception 'Contract-release dismissal source drift: review required.';
  end if;
end;
$preflight$;

do $catalog_constraint$
declare
  v_check text;
begin
  select pg_get_expr(conbin, conrelid) into v_check
  from pg_constraint
  where conrelid = 'public.daily_reward_catalog'::regclass
    and conname = 'daily_reward_catalog_effect_allowed' and contype = 'c';
  if v_check is null or strpos(v_check, '''form_boost''') = 0
    or strpos(v_check, '''contract_release''') > 0 then
    raise exception 'Unexpected daily reward effect constraint for contract release.';
  end if;
  alter table public.daily_reward_catalog drop constraint daily_reward_catalog_effect_allowed;
  execute format('alter table public.daily_reward_catalog add constraint daily_reward_catalog_effect_allowed check ((%s) or effect_kind = ''contract_release'')', v_check);
end;
$catalog_constraint$;

insert into public.daily_reward_catalog (
  reward_key, name, description, effect_summary, importance,
  effect_kind, effect_payload, icon_key, is_active
) values (
  'free-contract-release', 'Bon de sortie',
  'Permet de libérer un coureur professionnel ou un membre du staff de votre équipe sans indemnité de licenciement. Les salaires déjà dus restent dus.',
  'Licencie 1 coureur professionnel ou membre du staff sans indemnité',
  5, 'contract_release', '{"level":5}'::jsonb, 'contract-release', true
)
on conflict (reward_key) do update set
  name = excluded.name, description = excluded.description,
  effect_summary = excluded.effect_summary, importance = excluded.importance,
  effect_kind = excluded.effect_kind, effect_payload = excluded.effect_payload,
  icon_key = excluded.icon_key, is_active = excluded.is_active;

insert into public.inventory_catalog_items (
  item_key, name, category, rarity, description, effect_summary,
  effect_payload, icon_key, is_consumable, status
) values (
  'free-contract-release', 'Bon de sortie', 'other', 'uncommon',
  'Permet de libérer un coureur professionnel ou un membre du staff de votre équipe sans indemnité de licenciement. Les salaires déjà dus restent dus.',
  'Licencie 1 coureur professionnel ou membre du staff sans indemnité',
  '{"effectKind":"contract_release","level":5}'::jsonb,
  'contract-release', true, 'active'
)
on conflict (item_key) do update set
  name = excluded.name, category = excluded.category, rarity = excluded.rarity,
  description = excluded.description, effect_summary = excluded.effect_summary,
  effect_payload = excluded.effect_payload, icon_key = excluded.icon_key,
  is_consumable = excluded.is_consumable, status = excluded.status, updated_at = now();

-- Keep the existing exact-payload equivalences and add only this new pair.
do $equivalence$
declare
  v_definition text;
  v_anchor constant text := 'select coalesce((select mapping.canonical from (values';
begin
  v_definition := replace(pg_get_functiondef('private.inventory_consumable_equivalence(text,text,text,jsonb)'::regprocedure), chr(13), '');
  if strpos(v_definition, '''free-contract-release''') > 0
    or length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) then
    raise exception 'Unexpected inventory equivalence definition for contract release.';
  end if;
  execute replace(v_definition, v_anchor, v_anchor || E'\n'
    || $mapping$    ('daily_reward','free-contract-release','contract_release','{"level":5}'::jsonb,'free-contract-release'),
    ('item','free-contract-release','other','{"effectKind":"contract_release","level":5}'::jsonb,'free-contract-release'),$mapping$);
end;
$equivalence$;

-- An ordinary user cannot forge the fee waiver with request parameters or a
-- session GUC. Only the redemption definer can insert this transaction-scoped
-- capability; it is removed before success, or rolled back on any failure.
create table private.contract_release_waivers (
  transaction_id bigint not null,
  team_id uuid not null,
  target_type text not null check (target_type in ('rider', 'staff')),
  target_id uuid not null,
  primary key (transaction_id, team_id, target_type, target_id)
);
alter table private.contract_release_waivers enable row level security;
revoke all on table private.contract_release_waivers from public, anon, authenticated, service_role;

create table private.contract_release_receipts (
  request_id uuid primary key,
  director_id uuid not null references public.sporting_directors(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  target_type text not null check (target_type in ('rider', 'staff')),
  target_id uuid not null,
  target_name text not null,
  source_type text not null check (source_type in ('team_item', 'daily_reward')),
  inventory_item_id uuid references public.inventory_catalog_items(id) on delete restrict,
  daily_reward_inventory_id uuid references public.daily_reward_inventory(id) on delete cascade,
  compensation_waived numeric(14,2) not null check (compensation_waived > 0),
  response jsonb not null,
  created_at timestamptz not null default now(),
  constraint contract_release_receipts_source_present check (
    (source_type = 'team_item' and inventory_item_id is not null and daily_reward_inventory_id is null)
    or (source_type = 'daily_reward' and inventory_item_id is null and daily_reward_inventory_id is not null)
  ),
  constraint contract_release_receipts_response_object check (jsonb_typeof(response) = 'object')
);
create unique index contract_release_receipts_daily_inventory_once
  on private.contract_release_receipts(daily_reward_inventory_id)
  where daily_reward_inventory_id is not null;
alter table private.contract_release_receipts enable row level security;
revoke all on table private.contract_release_receipts from public, anon, authenticated, service_role;

-- CREATE OR REPLACE preserves the public dismissal ACLs. Their ordinary cash,
-- debt and welcome-scout behavior stays intact without a private capability.
do $dismissal_hooks$
declare
  v_definition text;
  v_staff_anchor constant text := E'  v_compensation := case\n    when v_cash_balance < 0 then 0';
  v_rider_anchor constant text := E'  v_compensation := case\n    when v_mutual_agreement then 0';
  v_departure_anchor constant text := $old$  update public.rider_contracts
  set status = 'terminated'
  where rider_id = p_rider_id
    and team_id = v_context.team_id
    and status = 'active';
  update public.rider_contracts
  set status = 'cancelled'
  where rider_id = p_rider_id
    and team_id = v_context.team_id
    and status = 'planned';$old$;
begin
  v_definition := replace(pg_get_functiondef('public.dismiss_current_team_staff(uuid)'::regprocedure), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_staff_anchor, '')) <> length(v_staff_anchor) then
    raise exception 'Unexpected staff dismissal fee anchor.';
  end if;
  execute replace(v_definition, v_staff_anchor, $new$  v_compensation := case
    when exists (
      select 1 from private.contract_release_waivers as waiver
      where waiver.transaction_id = txid_current() and waiver.team_id = v_context.team_id
        and waiver.target_type = 'staff' and waiver.target_id = p_contract_id
    ) then 0
    when v_cash_balance < 0 then 0$new$);

  v_definition := replace(pg_get_functiondef('public.dismiss_current_team_rider(uuid)'::regprocedure), chr(13), '');
  if length(v_definition) - length(replace(v_definition, v_rider_anchor, '')) <> length(v_rider_anchor)
    or length(v_definition) - length(replace(v_definition, v_departure_anchor, '')) <> length(v_departure_anchor) then
    raise exception 'Unexpected rider dismissal fee or departure anchor.';
  end if;
  v_definition := replace(v_definition, v_rider_anchor, $new$  v_compensation := case
    when exists (
      select 1 from private.contract_release_waivers as waiver
      where waiver.transaction_id = txid_current() and waiver.team_id = v_context.team_id
        and waiver.target_type = 'rider' and waiver.target_id = p_rider_id
    ) then 0
    when v_mutual_agreement then 0$new$);
  -- The departure trigger detaches the rider only after the final commitment
  -- disappears. End our renewal first, never another club's future contract.
  execute replace(v_definition, v_departure_anchor, $new$  update public.rider_contracts
  set status = 'cancelled'
  where rider_id = p_rider_id
    and team_id = v_context.team_id
    and status = 'planned';
  update public.rider_contracts
  set status = 'terminated'
  where rider_id = p_rider_id
    and team_id = v_context.team_id
    and status = 'active';$new$);
end;
$dismissal_hooks$;

create function private.contract_release_compensation(
  p_team_id uuid, p_season_id uuid, p_target_type text, p_target_id uuid
)
returns numeric language sql stable set search_path = ''
as $$
  select case
    when team_season.cash_balance < 0 then 0
    when p_target_type = 'rider' then public.calculate_rider_dismissal_compensation(p_team_id, p_target_id, p_season_id)
    when p_target_type = 'staff' then coalesce((
      select case when contract.salary_waived_season_id = p_season_id then 0
        else greatest(0, contract.salary_per_season - case
          when least(4, greatest(0, floor(season.current_day_number / 7.0)::integer)) < 4
            then round(contract.salary_per_season / 4, 2)
              * least(4, greatest(0, floor(season.current_day_number / 7.0)::integer))
          else contract.salary_per_season end) end
      from public.staff_contracts as contract
      where contract.id = p_target_id and contract.team_id = p_team_id and contract.status = 'active'
    ), 0)
    else 0 end
  from public.seasons as season
  join public.team_seasons as team_season on team_season.season_id = season.id and team_season.team_id = p_team_id
  where season.id = p_season_id
$$;
revoke all on function private.contract_release_compensation(uuid,uuid,text,uuid) from public, anon, authenticated, service_role;

create function private.contract_release_block_reason(
  p_team_id uuid, p_season_id uuid, p_target_type text, p_target_id uuid
)
returns text language plpgsql stable set search_path = ''
as $$
declare
  v_year integer;
  v_team_season_id uuid;
begin
  select season.game_year, team_season.id into v_year, v_team_season_id
  from public.seasons as season
  join public.team_seasons as team_season on team_season.season_id = season.id and team_season.team_id = p_team_id
  where season.id = p_season_id and season.status = 'active' and team_season.status in ('planned', 'active');
  if not found then return 'Aucune équipe active ne permet ce licenciement.'; end if;

  if p_target_type = 'staff' then
    if not exists (
      select 1 from public.staff_contracts as contract
      join public.seasons as starts on starts.id = contract.start_season_id
      left join public.seasons as ends on ends.id = contract.end_season_id
      where contract.id = p_target_id and contract.team_id = p_team_id and contract.status = 'active'
        and starts.game_year <= v_year and (ends.id is null or ends.game_year >= v_year)
    ) then return 'Ce membre du staff ne fait plus partie de votre équipe active.'; end if;
  elsif p_target_type = 'rider' then
    if not exists (
      select 1 from public.rider_contracts as contract
      join public.riders as rider on rider.id = contract.rider_id and rider.status = 'active'
      join public.seasons as starts on starts.id = contract.start_season_id
      join public.seasons as ends on ends.id = contract.end_season_id
      where contract.rider_id = p_target_id and contract.team_id = p_team_id and contract.status = 'active'
        and v_year between starts.game_year and ends.game_year
    ) then return 'Sélectionnez un coureur professionnel de votre équipe active.'; end if;
    if exists (
      select 1 from public.rider_contracts as successor
      where successor.rider_id = p_target_id and successor.team_id <> p_team_id
        and successor.status in ('active', 'planned')
    ) or exists (
      select 1 from public.direct_transfer_offers as offer
      join public.seasons as effective on effective.id = offer.effective_season_id and effective.status = 'planned'
      where offer.status = 'accepted' and (offer.rider_id = p_target_id or offer.offered_rider_id = p_target_id)
    ) then return 'Ce coureur possède un transfert différé accepté ou un engagement dans une autre équipe.'; end if;
    if exists (
      select 1 from public.transfer_market_listings as listing
      where listing.rider_id = p_target_id and listing.status = 'open'
        and (listing.seller_team_id is distinct from p_team_id or listing.has_received_bid
          or exists (select 1 from public.transfer_market_bids as bid where bid.listing_id = listing.id))
    ) then return 'Une enchère avec une offre empêche ce licenciement.'; end if;
    -- Read-only counterpart of assert_trade_races_not_started. Its seven-minute
    -- margin covers the worker's six-minute precomputation horizon.
    if exists (
      select 1 from public.race_rosters as roster
      join public.race_registrations as registration on registration.id = roster.race_registration_id
        and registration.status in ('pending', 'accepted')
      join public.race_editions as edition on edition.id = registration.race_edition_id
        and edition.status not in ('completed', 'cancelled')
      where roster.rider_id = p_target_id and roster.status in ('selected', 'confirmed')
        and (edition.status = 'in_progress' or exists (
          select 1 from public.stages as stage
          where stage.race_edition_id = edition.id and stage.status <> 'cancelled'
            and (stage.status in ('in_progress', 'completed')
              or stage.departure_at <= now() + interval '7 minutes'
              or exists (select 1 from public.official_stage_simulations as simulation where simulation.stage_id = stage.id)
              or exists (select 1 from public.official_stage_simulation_claims as claim where claim.stage_id = stage.id))
        ))
    ) then
      return 'Ce coureur participe à une course verrouillée ou en cours. Attendez la fin de l’épreuve.';
    end if;
  else
    return 'Choisissez un coureur professionnel ou un membre du staff.';
  end if;
  if coalesce(private.contract_release_compensation(p_team_id, p_season_id, p_target_type, p_target_id), 0) <= 0 then
    return 'Ce licenciement est déjà gratuit. Conservez votre Bon de sortie et utilisez le licenciement habituel.';
  end if;
  return null;
end;
$$;
revoke all on function private.contract_release_block_reason(uuid,uuid,text,uuid) from public, anon, authenticated, service_role;

-- Presentation only: no clock synchronization, settlement, stock mutation or
-- staff-level cap. Redemption obtains locks and repeats every eligibility rule.
create function public.get_current_contract_release_targets()
returns jsonb language plpgsql stable security definer set search_path = ''
set statement_timeout = '3s'
as $$
declare
  v_context record;
  v_riders jsonb;
  v_staff jsonb;
begin
  if auth.uid() is null then raise exception using errcode = '42501', message = 'Vous devez être connecté.'; end if;
  select assignment.team_id, season.id as season_id, season.game_year into v_context
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment on assignment.sporting_director_id = director.id
    and assignment.role = 'general_manager' and assignment.status = 'active'
  join public.seasons as season on season.status = 'active'
  join public.team_seasons as team_season on team_season.team_id = assignment.team_id and team_season.season_id = season.id
    and team_season.status in ('planned', 'active')
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1;
  if not found then return jsonb_build_object('riders', '[]'::jsonb, 'staffMembers', '[]'::jsonb); end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', target.id, 'name', target.name,
    'eligible', target.reason is null, 'reason', target.reason) order by target.name, target.id), '[]'::jsonb)
  into v_riders from (
    select distinct rider.id, concat_ws(' ', rider.first_name, rider.last_name) as name,
      private.contract_release_block_reason(v_context.team_id, v_context.season_id, 'rider', rider.id) as reason
    from public.rider_contracts as contract
    join public.riders as rider on rider.id = contract.rider_id and rider.status = 'active'
    join public.seasons as starts on starts.id = contract.start_season_id
    join public.seasons as ends on ends.id = contract.end_season_id
    where contract.team_id = v_context.team_id and contract.status = 'active'
      and v_context.game_year between starts.game_year and ends.game_year
  ) as target;

  select coalesce(jsonb_agg(jsonb_build_object('id', target.id, 'name', target.name,
    'role', target.role, 'level', target.level, 'eligible', target.reason is null, 'reason', target.reason)
    order by target.name, target.id), '[]'::jsonb)
  into v_staff from (
    select contract.id, concat_ws(' ', member.first_name, member.last_name) as name, member.role, member.level,
      private.contract_release_block_reason(v_context.team_id, v_context.season_id, 'staff', contract.id) as reason
    from public.staff_contracts as contract
    join public.staff_members as member on member.id = contract.staff_member_id
    join public.seasons as starts on starts.id = contract.start_season_id
    left join public.seasons as ends on ends.id = contract.end_season_id
    where contract.team_id = v_context.team_id and contract.status = 'active'
      and starts.game_year <= v_context.game_year and (ends.id is null or ends.game_year >= v_context.game_year)
  ) as target;
  return jsonb_build_object('riders', v_riders, 'staffMembers', v_staff);
end;
$$;
revoke all on function public.get_current_contract_release_targets() from public, anon, service_role;
grant execute on function public.get_current_contract_release_targets() to authenticated;

create function public.redeem_current_contract_release(p_target_type text, p_target_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '8s'
as $$
declare
  v_context record;
  v_receipt private.contract_release_receipts%rowtype;
  v_stock record;
  v_gift_id uuid;
  v_reason text;
  v_name text;
  v_compensation numeric(14,2);
  v_actual numeric;
  v_rider_result jsonb;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception using errcode = '42501', message = 'Vous devez être connecté.'; end if;
  if p_target_type is null or p_target_type not in ('rider', 'staff') or p_target_id is null or p_request_id is null then
    raise exception 'Choisissez une personne et une demande de licenciement valide.';
  end if;
  select director.id as director_id, assignment.team_id, season.id as season_id,
    team_season.id as team_season_id into v_context
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment on assignment.sporting_director_id = director.id
    and assignment.role = 'general_manager' and assignment.status = 'active'
  join public.seasons as season on season.status = 'active'
  join public.team_seasons as team_season on team_season.team_id = assignment.team_id and team_season.season_id = season.id
    and team_season.status in ('planned', 'active')
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1;
  if not found then raise exception 'Aucune équipe active ne correspond au Directeur Sportif.'; end if;

  if not pg_try_advisory_xact_lock(hashtextextended('contract-release-request:' || p_request_id::text, 0)) then
    raise exception 'Ce licenciement est déjà en cours. Réessayez dans quelques secondes.' using errcode = '55P03';
  end if;
  select * into v_receipt from private.contract_release_receipts where request_id = p_request_id;
  if found then
    if v_receipt.director_id <> v_context.director_id or v_receipt.team_id <> v_context.team_id
      or v_receipt.target_type <> p_target_type or v_receipt.target_id <> p_target_id then
      raise exception 'Cette demande correspond déjà à un autre licenciement.';
    end if;
    return v_receipt.response || jsonb_build_object('alreadyApplied', true);
  end if;

  perform 1 from public.seasons where id = v_context.season_id and status = 'active' for share nowait;
  if not found then raise exception 'La saison a changé. Actualisez la page.'; end if;

  if p_target_type = 'rider' then
    -- Same team/rider/contract/offer mutexes as transfers and race entries.
    perform private.lock_direct_transfer_scope(v_context.season_id, array[v_context.team_id], array[p_target_id]);
    perform 1 from public.riders where id = p_target_id for update nowait;
    perform 1 from public.transfer_market_listings where rider_id = p_target_id and status = 'open' order by id for update nowait;
    -- Existing transfer guard locks editions and stages FOR UPDATE in ID order.
    -- This also conflicts with the simulator claim's FK KEY SHARE locks. A
    -- weaker FOR SHARE would let a direct claim INSERT bypass the guard.
    perform private.assert_trade_races_not_started(p_target_id);
  else
    perform 1 from public.team_seasons where id = v_context.team_season_id for update nowait;
    perform 1 from public.staff_contracts where id = p_target_id and team_id = v_context.team_id for update nowait;
  end if;

  -- Settle already-due wages normally before considering any waiver. Neither
  -- posted debts nor historical financial-director savings are rewritten.
  perform public.settle_current_team_finances();
  v_reason := private.contract_release_block_reason(v_context.team_id, v_context.season_id, p_target_type, p_target_id);
  if v_reason is not null then raise exception '%', v_reason; end if;
  v_compensation := private.contract_release_compensation(v_context.team_id, v_context.season_id, p_target_type, p_target_id);

  -- All representations consume the same canonical pool. NOWAIT prevents a
  -- stock-first workflow from waiting on the team/contract locks held here.
  if not pg_try_advisory_xact_lock(hashtextextended('inventory-consumable-use:' || v_context.team_season_id::text || ':free-contract-release', 0)) then
    raise exception 'Un Bon de sortie est déjà en cours d’utilisation. Réessayez.' using errcode = '55P03';
  end if;
  select stock.id, stock.quantity, catalog.id as catalog_id into v_stock
  from public.team_item_inventory as stock
  join public.inventory_catalog_items as catalog on catalog.id = stock.inventory_item_id
    and catalog.item_key = 'free-contract-release' and catalog.category = 'other'
    and catalog.effect_payload = '{"effectKind":"contract_release","level":5}'::jsonb
    and catalog.status = 'active' and catalog.is_consumable
  where stock.team_season_id = v_context.team_season_id and stock.quantity > 0
  for update of stock nowait;
  if not found then
    select gift.id into v_gift_id
    from public.daily_reward_inventory as gift
    join public.daily_reward_catalog as catalog on catalog.reward_key = gift.reward_key
      and catalog.reward_key = 'free-contract-release' and catalog.effect_kind = 'contract_release'
      and catalog.effect_payload = '{"level":5}'::jsonb and catalog.is_active
    where gift.sporting_director_id = v_context.director_id and gift.team_season_id = v_context.team_season_id
      and gift.status = 'available' and gift.expires_after_game_year = 2147483647
    order by gift.acquired_at, gift.id limit 1
    for update of gift nowait;
    if not found then raise exception 'Votre équipe ne possède plus de Bon de sortie.'; end if;
  end if;

  if p_target_type = 'rider' then
    select concat_ws(' ', first_name, last_name) into v_name from public.riders where id = p_target_id;
  else
    select concat_ws(' ', member.first_name, member.last_name) into v_name
    from public.staff_contracts as contract join public.staff_members as member on member.id = contract.staff_member_id
    where contract.id = p_target_id;
  end if;

  insert into private.contract_release_waivers(transaction_id, team_id, target_type, target_id)
  values(txid_current(), v_context.team_id, p_target_type, p_target_id);
  if p_target_type = 'rider' then
    v_rider_result := public.dismiss_current_team_rider(p_target_id);
    v_actual := (v_rider_result ->> 'compensation')::numeric;
  else
    v_actual := public.dismiss_current_team_staff(p_target_id);
  end if;
  delete from private.contract_release_waivers
  where transaction_id = txid_current() and team_id = v_context.team_id and target_type = p_target_type and target_id = p_target_id;
  if v_actual is distinct from 0::numeric then raise exception 'Le licenciement gratuit n’a pas pu être appliqué.'; end if;

  v_result := jsonb_build_object('targetType', p_target_type, 'targetId', p_target_id, 'targetName', v_name,
    'compensationWaived', v_compensation, 'alreadyApplied', false,
    'message', 'Bon de sortie utilisé : ' || v_name || ' a été libéré sans indemnité de licenciement.');
  if v_stock.id is not null then
    if v_stock.quantity = 1 then delete from public.team_item_inventory where id = v_stock.id;
    else update public.team_item_inventory set quantity = quantity - 1, updated_at = now() where id = v_stock.id; end if;
  else
    update public.daily_reward_inventory set status = 'used', used_at = now(),
      usage_payload = jsonb_build_object('requestId', p_request_id, 'targetType', p_target_type,
        'targetId', p_target_id, 'compensationWaived', v_compensation)
    where id = v_gift_id;
  end if;
  insert into private.contract_release_receipts(request_id, director_id, team_id, target_type, target_id,
    target_name, source_type, inventory_item_id, daily_reward_inventory_id, compensation_waived, response)
  values(p_request_id, v_context.director_id, v_context.team_id, p_target_type, p_target_id, v_name,
    case when v_stock.id is not null then 'team_item' else 'daily_reward' end,
    v_stock.catalog_id, v_gift_id, v_compensation, v_result);
  return v_result;
exception when lock_not_available then
  raise exception 'Une opération concernant cette personne ou cet inventaire est en cours. Réessayez dans quelques secondes.' using errcode = '55P03';
end;
$$;
revoke all on function public.redeem_current_contract_release(text,uuid,uuid) from public, anon, service_role;
grant execute on function public.redeem_current_contract_release(text,uuid,uuid) to authenticated;

comment on function public.redeem_current_contract_release(text,uuid,uuid) is
  'Consomme exactement un Bon de sortie et réutilise le licenciement normal sans indemnité ; reçu idempotent et annulation atomique en cas d’erreur.';
notify pgrst, 'reload schema';
commit;
