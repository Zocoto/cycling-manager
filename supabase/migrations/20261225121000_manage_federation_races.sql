begin;
set local lock_timeout = '500ms';
set local statement_timeout = '10s';

-- A vote concerns the next edition of a race, not the creation file. This
-- includes native races, without granting a right to edit the current season.
create table public.national_federation_race_changes (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id),
  country_id uuid not null references public.countries(id),
  race_id uuid not null references public.races(id),
  target_season_id uuid not null references public.seasons(id),
  target_game_year integer not null,
  target_edition_id uuid not null,
  schedule_snapshot jsonb not null,
  submitted_by_director_id uuid not null references public.sporting_directors(id),
  action text not null check (action in ('promote','demote','retire')),
  source_category text not null check (source_category in ('regional','national','continental')),
  target_category text check (target_category in ('regional','national','continental')),
  stage_count integer not null check (stage_count > 0),
  promotion_cost integer not null check (promotion_cost >= 0),
  reservation_account_id uuid references public.national_federation_accounts(id),
  status text not null default 'voting' check (status in ('voting','approved','rejected','conflict')),
  vote_opened_at timestamptz not null,
  vote_closes_at timestamptz not null,
  settled_at timestamptz,
  unique (season_id,race_id),
  check (target_season_id <> season_id),
  check ((action = 'retire') = (target_category is null)),
  check ((action = 'promote') = (promotion_cost > 0)),
  check ((action = 'promote') = (reservation_account_id is not null)),
  check ((status = 'voting') = (settled_at is null))
);
create index federation_race_changes_due on public.national_federation_race_changes(vote_closes_at,id)
  where status = 'voting';
create index federation_race_changes_calendar on public.national_federation_race_changes(race_id,target_game_year desc)
  where status = 'approved';

-- Null choice is an abstention. Each affiliated team at opening has one ballot.
create table public.national_federation_race_change_votes (
  change_id uuid not null references public.national_federation_race_changes(id),
  team_id uuid not null references public.teams(id),
  sporting_director_id uuid not null references public.sporting_directors(id),
  choice text check (choice in ('approve','reject')),
  cast_at timestamptz,
  primary key (change_id,team_id),
  unique (change_id,sporting_director_id)
);
alter table public.national_federation_race_changes enable row level security;
alter table public.national_federation_race_change_votes enable row level security;
revoke all on public.national_federation_race_changes, public.national_federation_race_change_votes
  from public, anon, authenticated, service_role;
grant select on public.national_federation_race_changes, public.national_federation_race_change_votes to service_role;

-- Use the same price per stage as creation and annual accounting, including
-- for legacy tours with more stages than the creation form allows.
create function private.federation_race_promotion_cost(p_source text, p_stage_count integer)
returns integer language sql immutable set search_path = '' as $$
  select coalesce((select (target.annual_maintenance_cost - source.annual_maintenance_cost)::integer * p_stage_count
    from private.federation_race_quote(p_source,1,'{}') source
    cross join private.federation_race_quote(case p_source when 'regional' then 'national'
      when 'national' then 'continental' end,1,'{}') target),0)
$$;
revoke all on function private.federation_race_promotion_cost(text,integer) from public, anon, authenticated, service_role;

-- Resolve sponsor commitments in one pass per season. Include saved alternative
-- portfolios: changing ambition can restore any of these objectives verbatim.
create function private.federation_race_change_candidates(
  p_country_id uuid, p_season_id uuid, p_race_id uuid default null
) returns table (
  race_id uuid, source_category text, completed boolean, target_season_id uuid,
  target_game_year integer, target_edition_id uuid, stage_count integer,
  schedule_snapshot jsonb, blocked_reason text
) language sql stable security definer set search_path = '' as $$
  with season_pair as (
    select s.id, future.id as target_id, s.game_year + 1 as target_year
    from public.seasons s
    left join public.seasons future on future.game_year = s.game_year + 1 and future.status = 'planned'
    where s.id = p_season_id and s.status = 'active'
  ), offers as materialized (
    select o.id from public.sponsor_offers o join season_pair s on s.target_id = o.season_id
    where o.status in ('open','accepted')
  ), commitments as materialized (
    select o.target_details->>'raceId' as race_ref,
      coalesce(link.race_edition_id::text,o.target_details->>'raceEditionId') as edition_ref
    from offers join public.sponsor_objectives o on o.sponsor_offer_id = offers.id
    left join public.race_result_objectives link on link.objective_id = o.id
    union all
    select item->'target_details'->>'raceId', item->'target_details'->>'raceEditionId'
    from offers join private.sponsor_objective_ambition_plans plan on plan.sponsor_offer_id = offers.id
    cross join lateral jsonb_array_elements(plan.objectives) item
    union all
    select null, item->>'race_edition_id'
    from offers join private.sponsor_objective_ambition_plans plan on plan.sponsor_offer_id = offers.id
    cross join lateral jsonb_array_elements(plan.race_links) item
    union all
    select null, obj.race_edition_id::text
    from public.secondary_sponsor_objectives obj
    join public.secondary_sponsor_offers o on o.id = obj.offer_id
    join season_pair s on s.target_id = o.target_season_id
    where o.status in ('open','accepted')
  )
  select r.id, cat.code, source.status = 'completed', s.target_id, s.target_year,
    future.id, schedule.n, schedule.snapshot,
    case
      when s.target_id is null or future.id is null then 'L’édition de la saison prochaine n’est pas encore programmée.'
      when future.status not in ('planned','registration_open') then 'L’édition de la saison prochaine n’est plus modifiable.'
      when future.race_category_id <> source.race_category_id then 'Un autre changement de catégorie est déjà prévu.'
      when schedule.n = 0 or not schedule.ready then 'Le calendrier de la saison prochaine n’est plus disponible.'
      when exists (select from public.race_registrations reg where reg.race_edition_id = future.id)
        then 'Des inscriptions existent déjà pour la saison prochaine.'
      when exists (select from commitments c where c.race_ref = r.id::text or c.edition_ref = future.id::text)
        then 'Un objectif sponsor concerne déjà cette course la saison prochaine.'
    end
  from season_pair s
  join public.race_editions source on source.season_id = s.id and source.status <> 'cancelled'
  join public.races r on r.id = source.race_id
  join public.race_categories cat on cat.id = source.race_category_id
  left join public.race_editions future on future.race_id = r.id and future.season_id = s.target_id
  cross join lateral (
    select count(*)::integer n,
      bool_and(stage.status = 'planned' and d.season_id = s.target_id
        and stage.departure_at is not null and stage.departure_at > now()) ready,
      jsonb_agg(jsonb_build_array(stage.id,stage.stage_number,stage.season_day_id,stage.day_slot,
        extract(epoch from stage.departure_at)) order by stage.stage_number) snapshot
    from public.stages stage join public.season_days d on d.id = stage.season_day_id
    where stage.race_edition_id = future.id
  ) schedule
  where r.country_id = p_country_id and r.status = 'active' and r.competition_type = 'standard'
    and not r.is_grand_tour and not r.is_monument
    and cat.code in ('regional','national','continental')
    and (p_race_id is null or r.id = p_race_id)
$$;
revoke all on function private.federation_race_change_candidates(uuid,uuid,uuid)
  from public, anon, authenticated, service_role;

create function public.get_national_federation_race_changes(
  p_country_id uuid, p_season_id uuid, p_team_id uuid
) returns table(
  race_id uuid, change_id uuid, action text, status text, source_category text,
  target_category text, stage_count integer, promotion_cost integer, vote_closes_at timestamptz,
  electorate_count integer, approve_votes integer, reject_votes integer,
  viewer_vote text, can_vote boolean, blocked_reason text
) language sql stable security definer set search_path = '' as $$
  select r.race_id, c.id, c.action, c.status, r.source_category, c.target_category,
    coalesce(c.stage_count,r.stage_count),
    coalesce(c.promotion_cost, private.federation_race_promotion_cost(r.source_category,r.stage_count)),
    c.vote_closes_at, ballot.n, ballot.yes_count, ballot.no_count, ballot.viewer,
    coalesce(c.status = 'voting' and c.vote_closes_at > now() and ballot.eligible,false),
    case when c.id is null then r.blocked_reason end
  from private.federation_race_change_candidates(p_country_id,p_season_id) r
  left join public.national_federation_race_changes c on c.race_id = r.race_id and c.season_id = p_season_id
  cross join lateral (
    select count(*)::integer n, (count(*) filter (where v.choice = 'approve'))::integer yes_count,
      (count(*) filter (where v.choice = 'reject'))::integer no_count,
      max(v.choice) filter (where v.team_id = p_team_id) viewer, bool_or(v.team_id = p_team_id) eligible
    from public.national_federation_race_change_votes v where v.change_id = c.id
  ) ballot
$$;
revoke all on function public.get_national_federation_race_changes(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_national_federation_race_changes(uuid,uuid,uuid) to service_role;

create function private.announce_federation_race_change(p_change_id uuid, p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.national_federation_race_changes%rowtype;
  v_name text;
  v_country text;
  v_title text;
  v_detail text;
  v_member record;
  v_ref text;
begin
  select * into strict c from public.national_federation_race_changes where id = p_change_id;
  select r.name, lower(country.iso_alpha2) into v_name,v_country
  from public.races r join public.countries country on country.id = c.country_id where r.id = c.race_id;
  v_ref := 'federation-race-change:' || c.id || ':' || c.status;
  v_title := case c.status when 'voting' then 'Vote ouvert pour 24 h'
    when 'approved' then 'Décision adoptée' when 'rejected' then 'Proposition refusée'
    else 'Changement impossible' end;
  v_detail := v_name || ' · ' || case c.action when 'retire' then 'Retrait du calendrier'
    when 'promote' then 'Promotion' else 'Reclassement' end
    || case c.target_category when 'national' then ' en Nationale' when 'continental' then ' en Continentale'
      when 'regional' then ' en Régionale' else '' end || ' à partir de la saison ' || c.target_game_year || '.';
  if c.status = 'conflict' then
    v_detail := v_detail || ' Le calendrier ou les engagements ont changé. La proposition reste sans effet.';
  end if;
  if c.promotion_cost > 0 then
    v_detail := v_detail || ' ' || c.promotion_cost || ' € ' || case c.status
      when 'voting' then 'réservés.' when 'approved' then 'engagés.' else 'remboursés.' end;
  end if;
  insert into public.national_federation_journal_entries (
    country_id,season_id,day_number,category,title,detail,source_reference
  ) select c.country_id,s.id,coalesce(s.current_day_number,1),'governance',v_title,v_detail,v_ref
    from public.seasons s where s.id = p_season_id on conflict (source_reference) do nothing;
  for v_member in select team_id from public.national_federation_race_change_votes where change_id = c.id loop
    perform private.create_team_operational_message(
      v_member.team_id,'system','Assistant de la fédération',v_title,v_name,v_detail,
      '/jeu/federations/' || v_country || '?onglet=races',
      case when c.status = 'voting' then 'Consulter et voter' else 'Voir le résultat' end,
      v_ref || ':' || v_member.team_id,true,now()
    );
  end loop;
end;
$$;
revoke all on function private.announce_federation_race_change(uuid,uuid) from public, anon, authenticated, service_role;

create function public.propose_national_federation_race_change(
  p_country_code text, p_race_id uuid, p_action text
) returns uuid language plpgsql security definer set search_path = '' set statement_timeout = '10s' as $$
declare
  v_identity record;
  v_season public.seasons%rowtype;
  v_target uuid;
  v_race record;
  v_category text;
  v_cost integer := 0;
  v_account public.national_federation_accounts%rowtype;
  v_opened timestamptz;
  v_change uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if p_action is null or p_action not in ('promote','demote','retire') then
    raise exception 'Décision inconnue.';
  end if;
  select * into v_identity from public.get_current_federation_identity(p_country_code);
  select * into v_season from public.seasons where status = 'active' limit 1 for share;
  if v_identity.team_id is null or not exists (
    select from public.national_federation_terms t
    where t.country_id = v_identity.country_id and t.governance_mode = 'elected'
      and t.president_director_id = v_identity.sporting_director_id
      and v_season.game_year between t.start_game_year and t.end_game_year
  ) then raise exception 'Seul le président élu peut proposer ce changement.'; end if;
  select id into v_target from public.seasons
    where game_year = v_season.game_year + 1 and status = 'planned' for share;
  if v_target is null then raise exception 'Le calendrier de la saison prochaine est indisponible.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('federation-race-calendar:' || v_target::text,0));
  select * into v_race from private.federation_race_change_candidates(v_identity.country_id,v_season.id,p_race_id);
  if p_race_id is null or v_race.race_id is null then raise exception 'Course non modifiable.'; end if;
  if v_race.blocked_reason is not null then raise exception '%',v_race.blocked_reason; end if;
  if exists (select from public.national_federation_race_changes
    where race_id = p_race_id and season_id = v_season.id) then
    raise exception 'Cette course a déjà fait l’objet d’un vote cette saison.';
  end if;
  if p_action = 'promote' then
    if not v_race.completed then raise exception 'Attendez la fin de l’édition actuelle avant de demander une promotion.'; end if;
    v_category := case v_race.source_category when 'regional' then 'national' when 'national' then 'continental' end;
  elsif p_action = 'demote' then
    v_category := case v_race.source_category when 'continental' then 'national' when 'national' then 'regional' end;
  end if;
  if p_action <> 'retire' and not exists (
    select from public.race_categories where code = v_category and is_active
  ) then raise exception 'Changement de catégorie impossible.'; end if;
  if p_action = 'promote' then
    v_cost := private.federation_race_promotion_cost(v_race.source_category,v_race.stage_count);
    perform public.initialize_due_national_federation_accounts();
    select * into v_account from public.national_federation_accounts
      where country_id = v_identity.country_id and season_id = v_season.id for update;
    if v_account.id is null or v_account.balance
      - private.get_national_federation_reserved_hosting_amount(v_identity.country_id,v_season.id) < v_cost then
      raise exception 'Budget disponible insuffisant pour réserver cette promotion.';
    end if;
  end if;
  v_opened := clock_timestamp();
  if not coalesce(v_opened < private.get_national_federation_race_vote_deadline(v_season.id),false) then
    raise exception 'La période d’ouverture des votes est terminée.';
  end if;
  insert into public.national_federation_race_changes(
    season_id,country_id,race_id,target_season_id,target_game_year,target_edition_id,schedule_snapshot,
    submitted_by_director_id,action,source_category,target_category,stage_count,promotion_cost,
    reservation_account_id,vote_opened_at,vote_closes_at
  ) values (
    v_season.id,v_identity.country_id,p_race_id,v_target,v_race.target_game_year,v_race.target_edition_id,
    v_race.schedule_snapshot,v_identity.sporting_director_id,p_action,v_race.source_category,v_category,
    v_race.stage_count,v_cost,v_account.id,v_opened,v_opened + interval '24 hours'
  ) returning id into v_change;
  insert into public.national_federation_race_change_votes(change_id,team_id,sporting_director_id,choice,cast_at)
  select v_change,ts.team_id,m.sporting_director_id,
    case when ts.team_id = v_identity.team_id then 'approve' end,
    case when ts.team_id = v_identity.team_id then v_opened end
  from public.team_seasons ts join public.team_manager_assignments m
    on m.team_id = ts.team_id and m.role = 'general_manager' and m.status = 'active'
  where ts.season_id = v_season.id and ts.registration_country_id = v_identity.country_id
    and ts.status in ('planned','active','completed')
  on conflict do nothing;
  if not exists (
    select from public.national_federation_race_change_votes where change_id = v_change
      and team_id = v_identity.team_id and sporting_director_id = v_identity.sporting_director_id
  ) then raise exception 'Le président doit être affilié à la fédération.'; end if;
  if v_cost > 0 then
    update public.national_federation_accounts set balance = balance - v_cost, updated_at = now()
      where id = v_account.id;
    insert into public.national_federation_transactions(
      account_id,day_number,amount,category,description,source_reference,metadata
    ) select v_account.id,v_season.current_day_number,-v_cost,'race_creation',
      'Réservation pour la promotion de ' || name || '.','federation-race-change:' || v_change || ':reservation',
      jsonb_build_object('changeId',v_change,'raceId',p_race_id)
      from public.races where id = p_race_id;
  end if;
  perform private.announce_federation_race_change(v_change,v_season.id);
  return v_change;
end;
$$;
revoke all on function public.propose_national_federation_race_change(text,uuid,text) from public, anon;
grant execute on function public.propose_national_federation_race_change(text,uuid,text) to authenticated;

create function public.vote_national_federation_race_change(
  p_country_code text, p_change_id uuid, p_choice text
) returns uuid language plpgsql security definer set search_path = '' set statement_timeout = '5s' as $$
declare
  v_identity record;
  v_closes timestamptz;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if p_choice is null or p_choice not in ('approve','reject') then raise exception 'Choix de vote invalide.'; end if;
  select * into v_identity from public.get_current_federation_identity(p_country_code);
  select c.vote_closes_at into v_closes from public.national_federation_race_changes c
    join public.seasons s on s.id = c.season_id and s.status = 'active'
    where c.id = p_change_id and c.country_id = v_identity.country_id and c.status = 'voting'
    for update of c;
  if v_closes is null or v_closes <= clock_timestamp() then raise exception 'Ce vote est clos ou introuvable.'; end if;
  update public.national_federation_race_change_votes set choice = p_choice, cast_at = clock_timestamp()
    where change_id = p_change_id and team_id = v_identity.team_id
      and sporting_director_id = v_identity.sporting_director_id;
  if not found then raise exception 'Vous ne faites pas partie du corps électoral de ce scrutin.'; end if;
  return p_change_id;
end;
$$;
revoke all on function public.vote_national_federation_race_change(text,uuid,text) from public, anon;
grant execute on function public.vote_national_federation_race_change(text,uuid,text) to authenticated;

-- The former one-click cancellation also cancelled races during the active
-- season. All users must now go through the same ballot, native race or not.
revoke all on function public.cancel_national_federation_race(text,uuid)
  from public,anon,authenticated,service_role;

-- Revalidate after taking the calendar and edition locks. No date, stage,
-- objective or registration is moved or deleted to make a ballot succeed.
create function private.apply_federation_race_change(c public.national_federation_race_changes)
returns void language plpgsql security definer set search_path = '' as $$
declare
  candidate record;
  v_count integer;
  v_category uuid;
begin
  perform from public.seasons where id = c.target_season_id and game_year = c.target_game_year
    and status = 'planned' for share;
  if not found then raise exception 'La saison cible est indisponible.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('federation-race-calendar:' || c.target_season_id::text,0));
  perform from public.races where id = c.race_id for share;
  perform from public.race_editions where id = c.target_edition_id
    and season_id = c.target_season_id and race_id = c.race_id for update;
  if not found then raise exception 'Édition remplacée.'; end if;
  perform from public.stages where race_edition_id = c.target_edition_id order by id for update;
  select * into candidate from private.federation_race_change_candidates(c.country_id,c.season_id,c.race_id);
  if candidate.race_id is null or candidate.blocked_reason is not null
      or candidate.source_category is distinct from c.source_category
      or candidate.target_edition_id is distinct from c.target_edition_id
      or candidate.target_season_id is distinct from c.target_season_id
      or candidate.schedule_snapshot is distinct from c.schedule_snapshot
      or (c.action = 'promote' and not candidate.completed) then
    raise exception 'Le calendrier ou les engagements ont changé.';
  end if;
  if c.action = 'retire' then
    update public.stages set status = 'cancelled'
      where race_edition_id = c.target_edition_id and status = 'planned';
    get diagnostics v_count = row_count;
    if v_count <> c.stage_count then raise exception 'Retrait incomplet.'; end if;
    update public.race_editions set status = 'cancelled' where id = c.target_edition_id;
    if not found then raise exception 'Édition non retirée.'; end if;
  else
    select id into v_category from public.race_categories where code = c.target_category and is_active;
    if v_category is null then raise exception 'Catégorie indisponible.'; end if;
    update public.race_editions set race_category_id = v_category,
      minimum_reputation = case c.target_category when 'continental' then 100 else 0 end,
      registration_policy = 'open', field_limit = case c.target_category when 'regional' then 16 else 30 end
      where id = c.target_edition_id;
    if not found then raise exception 'Catégorie non appliquée.'; end if;
  end if;
end;
$$;
revoke all on function private.apply_federation_race_change(public.national_federation_race_changes)
  from public, anon, authenticated, service_role;

create function private.settle_due_federation_race_changes(p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.national_federation_race_changes%rowtype;
  v_approved boolean;
  v_outcome text;
  v_account uuid;
  v_day integer;
begin
  select coalesce(current_day_number,1) into v_day from public.seasons where id = p_season_id and status = 'active';
  if not found then return; end if;
  for c in
    select * from public.national_federation_race_changes where status = 'voting' and vote_closes_at <= now()
      order by vote_closes_at,id limit 8 for update skip locked
  loop
    select count(*) filter (where choice = 'approve') > count(*) filter (where choice = 'reject')
      into v_approved from public.national_federation_race_change_votes where change_id = c.id;
    v_outcome := 'rejected';
    if v_approved then
      begin
        if c.season_id <> p_season_id then raise exception 'Saison du scrutin terminée.'; end if;
        perform private.apply_federation_race_change(c);
        v_outcome := 'approved';
      exception when raise_exception or integrity_constraint_violation then
        -- The nested transaction discards the entire attempted edition change.
        raise warning 'Décision fédérale % non appliquée : %',c.id,sqlerrm;
        v_outcome := 'conflict';
      end;
    end if;
    if v_outcome <> 'approved' and c.promotion_cost > 0 then
      -- A rollover may already have copied the old balance. In that case wait
      -- for a current account and refund it, never a closed season.
      select id into v_account from public.national_federation_accounts
        where season_id = p_season_id and country_id = c.country_id for update;
      if v_account is null then continue; end if;
      insert into public.national_federation_transactions(
        account_id,day_number,amount,category,description,source_reference,metadata
      ) select v_account,v_day,c.promotion_cost,'refund','Remboursement de la promotion de ' || name || '.',
        'federation-race-change:' || c.id || ':refund',
        jsonb_build_object('changeId',c.id,'raceId',c.race_id,'reservationAccountId',c.reservation_account_id)
        from public.races where id = c.race_id on conflict (source_reference) do nothing;
      if found then
        update public.national_federation_accounts set balance = balance + c.promotion_cost,updated_at = now()
          where id = v_account;
      end if;
    end if;
    update public.national_federation_race_changes set status = v_outcome,settled_at = now() where id = c.id;
    perform private.announce_federation_race_change(c.id,p_season_id);
  end loop;
end;
$$;
revoke all on function private.settle_due_federation_race_changes(uuid) from public, anon, authenticated, service_role;

-- Reuse the existing cron's advisory lock and current-season lock.
do $patch$
declare
  definition text := replace(pg_get_functiondef('public.settle_due_national_federation_race_votes()'::regprocedure),chr(13),'');
  anchor text := '  for v_project in';
begin
  if length(definition) - length(replace(definition,anchor,'')) <> length(anchor)
    or strpos(definition,'settle-federation-race-votes') = 0 then raise exception 'Unexpected federation settlement.'; end if;
  execute replace(definition,anchor,'  perform private.settle_due_federation_race_changes(v_season.id);' || chr(10) || anchor);
end;
$patch$;

-- Regeneration can copy an older source year. Apply only decisions already in
-- effect for the planned target, including withdrawals of non-project races.
-- Leave unrelated cancellations (e.g. championships) to their own routines.
do $patch$
declare
  definition text := replace(pg_get_functiondef('public.provision_season_race_calendar(uuid,uuid)'::regprocedure),chr(13),'');
  pair text[];
begin
  foreach pair slice 1 in array array[
    array['    source.race_category_id,','    coalesce(decision.category_id,source.race_category_id),'],
    array[$old$    source.minimum_reputation,
    source.registration_policy,
    source.field_limit
  from public.race_editions as source
  where source.season_id = p_source_season_id$old$,
    $new$    case decision.code when 'continental' then 100 when 'national' then 0 when 'regional' then 0
      else source.minimum_reputation end,
    case when decision.category_id is not null then 'open' else source.registration_policy end,
    case decision.code when 'regional' then 16 when 'national' then 30 when 'continental' then 30
      else source.field_limit end
  from public.race_editions as source
  left join lateral (
    select change.action,cat.id as category_id,cat.code
    from public.national_federation_race_changes change
    join public.seasons s on s.id = p_target_season_id and s.status = 'planned'
      and change.target_game_year <= s.game_year
    left join public.race_categories cat on cat.code = change.target_category
    where change.race_id = source.race_id and change.status = 'approved'
    order by change.target_game_year desc limit 1
  ) decision on true
  where source.season_id = p_source_season_id and decision.action is distinct from 'retire'$new$]
  ] loop
    if length(definition) - length(replace(definition,pair[1],'')) <> length(pair[1]) then
      raise exception 'Unexpected calendar projection at %',left(pair[1],60);
    end if;
    definition := replace(definition,pair[1],pair[2]);
  end loop;
  if strpos(definition,'and target_edition.season_id = p_target_season_id') = 0 then
    raise exception 'Unexpected calendar template selector.';
  end if;
  execute replace(definition,'and target_edition.season_id = p_target_season_id',
    $selector$and target_edition.season_id = p_target_season_id
   and not exists (
     select from public.national_federation_race_changes withdrawal
     where withdrawal.race_id = target_edition.race_id and withdrawal.target_season_id = p_target_season_id
       and withdrawal.status = 'approved' and withdrawal.action = 'retire'
   )$selector$);
end;
$patch$;

-- Global names, race identity and the project stay intact throughout S.
-- Synchronize only the metadata that becomes effective on activation of S+1.
create function private.activate_federation_race_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.races r set status = 'discontinued'
    from public.national_federation_race_changes c
    where c.target_season_id = new.id and c.status = 'approved' and c.action = 'retire'
      and r.id = c.race_id and r.country_id = c.country_id and r.competition_type = 'standard';
  update public.national_federation_race_projects project set status = 'cancelled',updated_at = now()
    from public.national_federation_race_changes c
    where c.target_season_id = new.id and c.status = 'approved' and c.action = 'retire'
      and project.race_id = c.race_id and project.status in ('scheduled','active');
  update public.national_federation_race_projects project
    set category_code = c.target_category, race_category_id = cat.id,
      annual_maintenance_cost = cost.annual_maintenance_cost * c.stage_count, updated_at = now()
    from public.national_federation_race_changes c
    join public.race_categories cat on cat.code = c.target_category
    cross join lateral private.federation_race_quote(c.target_category,1,'{}') cost
    where c.target_season_id = new.id and c.status = 'approved' and c.action <> 'retire'
      and project.race_id = c.race_id and project.status in ('scheduled','active');
  return null;
end;
$$;
revoke all on function private.activate_federation_race_changes() from public, anon, authenticated, service_role;
create trigger activate_federation_race_changes after update of status on public.seasons
  for each row when (new.status = 'active' and old.status = 'planned')
  execute function private.activate_federation_race_changes();

commit;
