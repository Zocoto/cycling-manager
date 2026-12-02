begin;
set local lock_timeout = '1s';
set local statement_timeout = '8s';

create function private.get_current_team_roster_arbitration_context()
returns table (team_id uuid, season_id uuid)
language sql
stable
set search_path = ''
as $$
  select assignment.team_id, season.id
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment
    on assignment.sporting_director_id = director.id
   and assignment.role = 'general_manager'
   and assignment.status = 'active'
  join public.seasons as season on season.status = 'active' and season.game_year >= 6
  join public.team_seasons as team_season
    on team_season.team_id = assignment.team_id
   and team_season.season_id = season.id
   and team_season.status = 'active'
  where director.auth_user_id = auth.uid()
    and director.status = 'active'
  limit 1
$$;

create function private.get_team_active_roster_rider_ids(p_team_id uuid, p_season_id uuid)
returns table (rider_id uuid)
language sql
stable
set search_path = ''
as $$
  select distinct contract.rider_id
  from public.seasons as season
  join public.rider_contracts as contract
    on contract.team_id = p_team_id and contract.status = 'active'
  join public.riders as rider on rider.id = contract.rider_id and rider.status = 'active'
  join public.seasons as starts on starts.id = contract.start_season_id
  join public.seasons as ends on ends.id = contract.end_season_id
  where season.id = p_season_id
    and season.status = 'active'
    and season.game_year between starts.game_year and ends.game_year
$$;

create function private.get_team_actual_roster_overflow(p_team_id uuid, p_season_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(0, count(*)::integer - public.get_team_roster_limit(p_team_id))
  from private.get_team_active_roster_rider_ids(p_team_id, p_season_id)
$$;

create function private.get_team_roster_arbitration_eligible_rider_ids(
  p_team_id uuid,
  p_season_id uuid
)
returns table (rider_id uuid)
language sql
stable
set search_path = ''
as $$
  select roster.rider_id
  from private.get_team_active_roster_rider_ids(p_team_id, p_season_id) as roster
  where not exists (
    select 1
    from public.rider_contracts as successor
    where successor.rider_id = roster.rider_id
      and successor.team_id <> p_team_id
      and successor.status in ('active', 'planned')
  )
    and not exists (
      select 1
      from public.direct_transfer_offers as offer
      join public.seasons as effective on effective.id = offer.effective_season_id
      where offer.status = 'accepted' and effective.status = 'planned'
        and (offer.rider_id = roster.rider_id or offer.offered_rider_id = roster.rider_id)
    )
    and not exists (
      select 1
      from public.transfer_market_listings as listing
      where listing.rider_id = roster.rider_id and listing.status = 'open'
        and (
          listing.seller_team_id is distinct from p_team_id or listing.has_received_bid
          or exists (select 1 from public.transfer_market_bids as bid where bid.listing_id = listing.id)
        )
    )
$$;

create function public.get_current_team_roster_arbitration()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set statement_timeout = '3s'
as $$
declare
  v_context record;
  v_overflow integer := 0;
  v_eligible uuid[] := array[]::uuid[];
begin
  select * into v_context from private.get_current_team_roster_arbitration_context();
  if found then
    v_overflow := private.get_team_actual_roster_overflow(v_context.team_id, v_context.season_id);
    if v_overflow > 0 then
      select coalesce(array_agg(eligible.rider_id order by eligible.rider_id), array[]::uuid[])
      into v_eligible
      from private.get_team_roster_arbitration_eligible_rider_ids(v_context.team_id, v_context.season_id) as eligible;
    end if;
  end if;
  return jsonb_build_object('overflowCount', v_overflow, 'eligibleRiderIds', v_eligible);
end;
$$;

create function public.release_current_team_roster_overflow(p_rider_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '8s'
as $$
declare
  v_context record;
  v_rider_id uuid;
  v_overflow integer;
  v_terminated_count integer;
begin
  if p_rider_ids is null or cardinality(p_rider_ids) = 0 or exists (
    select 1 from unnest(p_rider_ids) as selection(rider_id)
    group by selection.rider_id
    having selection.rider_id is null or count(*) > 1
  ) then
    raise exception 'La sélection des coureurs à libérer est invalide.';
  end if;

  select * into v_context from private.get_current_team_roster_arbitration_context();
  if not found then
    raise exception 'Aucune équipe active ne permet cet arbitrage d’effectif.';
  end if;

  perform 1 from public.seasons as season
  where season.id = v_context.season_id and season.status = 'active'
  for share nowait;
  if not found then
    raise exception 'La saison a changé. Actualisez la page.';
  end if;

  -- Follow the same team, rider and contract locking order as direct offers.
  perform private.lock_direct_transfer_scope(v_context.season_id, array[v_context.team_id], p_rider_ids);
  if not exists (
    select 1
    from private.get_current_team_roster_arbitration_context() as context
    where context.team_id = v_context.team_id and context.season_id = v_context.season_id
  ) then
    raise exception 'Aucune équipe active ne permet cet arbitrage d’effectif.';
  end if;

  perform 1 from public.riders as rider
  where rider.id = any(p_rider_ids)
  order by rider.id
  for update nowait;

  -- Bids acquire this listing row lock before writing, so recheck bids below
  -- before cancelling a listing. Rider locks prevent new open listings.
  perform 1 from public.transfer_market_listings as listing
  where listing.rider_id = any(p_rider_ids) and listing.status = 'open'
  order by listing.id
  for update nowait;

  v_overflow := private.get_team_actual_roster_overflow(v_context.team_id, v_context.season_id);
  if v_overflow = 0 or cardinality(p_rider_ids) <> v_overflow then
    raise exception 'L’effectif a changé. Sélectionnez exactement le nombre de coureurs en trop.';
  end if;

  if (
    select count(*) from private.get_team_roster_arbitration_eligible_rider_ids(v_context.team_id, v_context.season_id) as eligible
    where eligible.rider_id = any(p_rider_ids)
  ) <> v_overflow then
    raise exception 'Au moins un coureur sélectionné ne peut plus être libéré.';
  end if;

  for v_rider_id in select rider_id from unnest(p_rider_ids) as selection(rider_id) order by rider_id loop
    perform public.cancel_pending_direct_transfer_offers(
      v_rider_id, v_context.team_id, 'Le coureur a été libéré lors de la régularisation de l’effectif.'
    );
  end loop;

  update public.transfer_market_listings as listing
  set status = 'cancelled', settled_at = now()
  where listing.rider_id = any(p_rider_ids)
    and listing.seller_team_id = v_context.team_id and listing.status = 'open';

  -- Close our future commitments first. Terminating the active contracts
  -- invokes the normal departure trigger with no remaining successor.
  update public.rider_contracts as contract
  set status = 'cancelled'
  where contract.rider_id = any(p_rider_ids)
    and contract.team_id = v_context.team_id and contract.status = 'planned';

  update public.rider_contracts as contract
  set status = 'terminated'
  where contract.rider_id = any(p_rider_ids)
    and contract.team_id = v_context.team_id and contract.status = 'active';
  get diagnostics v_terminated_count = row_count;
  if v_terminated_count <> v_overflow then
    raise exception 'L’effectif a changé. Actualisez la page.';
  end if;

  update public.riders as rider
  set status = 'free_agent'
  where rider.id = any(p_rider_ids);

  return v_terminated_count;
exception
  when lock_not_available then
    raise exception 'Une opération concernant cet effectif est déjà en cours. Réessayez dans quelques secondes.'
      using errcode = '55P03';
end;
$$;

revoke all on function private.get_current_team_roster_arbitration_context(),
  private.get_team_active_roster_rider_ids(uuid,uuid), private.get_team_actual_roster_overflow(uuid,uuid),
  private.get_team_roster_arbitration_eligible_rider_ids(uuid,uuid) from public, anon, authenticated;
revoke all on function public.get_current_team_roster_arbitration(),
  public.release_current_team_roster_overflow(uuid[]) from public, anon, service_role;
grant execute on function public.get_current_team_roster_arbitration(),
  public.release_current_team_roster_overflow(uuid[]) to authenticated;

notify pgrst, 'reload schema';
commit;
