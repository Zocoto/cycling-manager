-- Future Nations Cups only. No backfill, repricing or change to opening grants.
begin;
set local lock_timeout = '500ms';
set local statement_timeout = '10s';
set local application_name = 'nations-cup-rewards-s6-20261129';

-- Preserve every previous CC/CM/NC rule behind the new, season-gated branch.
do $guard$
declare v_body text; v_definition text;
begin
  if to_regprocedure('private.calculate_federation_race_club_reward_before_s6(text,integer,integer)') is null then
    select prosrc into strict v_body from pg_proc
      where oid = 'private.calculate_federation_race_club_reward(text,integer,integer)'::regprocedure;
    if position($anchor$('nations_cup', true,               1, 1, 150, 12000,$anchor$ in v_body) = 0
      or position($anchor$('continental_championship', true,$anchor$ in v_body) = 0 then
      raise exception 'Unexpected federation club reward scale; no rule replaced.';
    end if;
    v_definition:=pg_get_functiondef('private.calculate_federation_race_club_reward(text,integer,integer)'::regprocedure);
    if position('FUNCTION private.calculate_federation_race_club_reward(' in v_definition)=0 then
      raise exception 'Unexpected federation reward function header.';
    end if;
    execute replace(v_definition,'FUNCTION private.calculate_federation_race_club_reward(',
      'FUNCTION private.calculate_federation_race_club_reward_before_s6(');
  end if;
end;
$guard$;

create or replace function private.calculate_federation_race_club_reward(
  p_competition_type text, p_game_year integer, p_final_rank integer
)
returns table (reputation_points integer, experience_points integer, cash_prize numeric, uci_points integer)
language plpgsql immutable set search_path = '' as $$
begin
  if p_competition_type = 'nations_cup' and p_game_year >= 6 and p_game_year % 4 <> 0 then
    return query select
      case when p_final_rank = 1 then 1 else 0 end,
      case when p_final_rank is null or p_final_rank < 1 then 0
        when p_final_rank = 1 then 225 when p_final_rank = 2 then 150
        when p_final_rank = 3 then 105 when p_final_rank <= 5 then 68
        when p_final_rank <= 10 then 38 when p_final_rank <= 15 then 18
        when p_final_rank <= 20 then 9 else 5 end,
      (case when p_final_rank is null or p_final_rank < 1 then 0
        when p_final_rank = 1 then 30000 when p_final_rank = 2 then 20000
        when p_final_rank = 3 then 12000 when p_final_rank <= 5 then 6000
        when p_final_rank <= 10 then 3000 when p_final_rank <= 20 then 1000 else 500 end)::numeric,
      0;
  else
    return query select * from private.calculate_federation_race_club_reward_before_s6(
      p_competition_type, p_game_year, p_final_rank);
  end if;
end;
$$;
revoke all on function private.calculate_federation_race_club_reward(text,integer,integer),
  private.calculate_federation_race_club_reward_before_s6(text,integer,integer)
  from public, anon, authenticated, service_role;

create or replace function private.calculate_nations_cup_federation_prize(
  p_division integer, p_pool_rank integer, p_completed_events integer
)
returns numeric language sql immutable parallel safe set search_path = '' as $$
  select case when p_division is null or p_division not between 1 and 4 or p_pool_rank is null or p_pool_rank < 1
    or coalesce(p_completed_events,0) <= 0 then 0::numeric
  else round((case p_division when 1 then 1200000 when 2 then 800000 when 3 then 500000 else 300000 end)
    * (case p_pool_rank when 1 then 1.00 when 2 then 0.80 when 3 then 0.65
      else case when p_pool_rank <= 5 then 0.50 when p_pool_rank <= 8 then 0.35
        when p_pool_rank <= 12 then 0.20 else 0.10 end end)
    * least(5,greatest(0,p_completed_events))::numeric / 5)
  end;
$$;
revoke all on function private.calculate_nations_cup_federation_prize(integer,integer,integer)
  from public, anon, authenticated, service_role;

-- Keep old editions readable exactly as before. From S6 onward the nation
-- represented in the official selection owns the points after naturalization.
do $identity$
declare v_definition text; v_old text; v_new text;
begin
  v_definition:=replace(pg_get_functiondef('public.get_national_federation_nations_cup_standings(uuid)'::regprocedure),chr(13),'');
  if position('nc_selection.country_id' in v_definition)=0 then
    v_old:=E'      rider.country_id,\n      count(*)::integer as events_count,';
    v_new:=E'      case when (select game_year from season_context)>=6 then nc_selection.country_id else rider.country_id end as country_id,\n      count(*)::integer as events_count,';
    if (length(v_definition)-length(replace(v_definition,v_old,'')))/length(v_old)<>1 then raise exception 'Unexpected Nations Cup country SELECT anchor.'; end if;
    v_definition:=replace(v_definition,v_old,v_new);
    v_old:=E'    join public.riders as rider on rider.id = roster.rider_id\n    where result.status = ''classified''';
    v_new:=E'    join public.riders as rider on rider.id = roster.rider_id\n    left join public.national_federation_selection_race_links nc_link\n      on (select game_year from season_context)>=6\n      and nc_link.race_registration_id=roster.race_registration_id and nc_link.race_edition_id=edition.id\n    left join public.national_federation_selection_lists nc_selection\n      on nc_selection.id=nc_link.selection_list_id and nc_selection.season_id=edition.season_id\n    where result.status = ''classified''';
    if (length(v_definition)-length(replace(v_definition,v_old,'')))/length(v_old)<>1 then raise exception 'Unexpected Nations Cup country JOIN anchor.'; end if;
    v_definition:=replace(v_definition,v_old,v_new);
    v_old:='    group by rider.country_id';
    v_new:='    group by case when (select game_year from season_context)>=6 then nc_selection.country_id else rider.country_id end';
    if (length(v_definition)-length(replace(v_definition,v_old,'')))/length(v_old)<>1 then raise exception 'Unexpected Nations Cup country GROUP anchor.'; end if;
    execute replace(v_definition,v_old,v_new);
  end if;
end;
$identity$;

create or replace function public.get_nations_cup_roster_identities(p_roster_ids uuid[])
returns table(id uuid,rider_id uuid,country_id uuid)
language plpgsql stable security definer set search_path = ''
set statement_timeout = '3s' set lock_timeout = '250ms' as $$
begin
  if coalesce(cardinality(p_roster_ids),0)>100 then
    raise exception 'Nations Cup identity reads are limited to 100 rosters.' using errcode='22023';
  end if;
  return query select roster.id,roster.rider_id,selection.country_id
  from public.race_rosters roster
  join public.race_registrations registration on registration.id=roster.race_registration_id
  join public.race_editions edition on edition.id=registration.race_edition_id
  join public.races race on race.id=edition.race_id and race.competition_type='nations_cup'
  join public.seasons season on season.id=edition.season_id and season.game_year>=6 and season.game_year%4<>0
  join public.national_federation_nations_cup_heats heat on heat.race_edition_id=edition.id and heat.season_id=season.id
  left join public.national_federation_selection_race_links link
    on link.race_registration_id=registration.id and link.race_edition_id=edition.id
  left join public.national_federation_selection_lists selection
    on selection.id=link.selection_list_id and selection.season_id=edition.season_id
  where roster.id=any(p_roster_ids) order by roster.id;
end;
$$;
revoke all on function public.get_nations_cup_roster_identities(uuid[]) from public,anon,authenticated;
grant execute on function public.get_nations_cup_roster_identities(uuid[]) to service_role;

-- Add one transaction category while preserving every currently allowed one.
do $category$
declare v_check text;
begin
  select pg_get_constraintdef(oid) into strict v_check from pg_constraint
    where conrelid = 'public.national_federation_transactions'::regclass
      and conname = 'national_federation_transactions_category_allowed';
  if position('nations_cup_prize' in v_check) = 0 then
    if position('quadrennial_prize' in v_check) = 0 or position('season_carryover' in v_check) = 0 then
      raise exception 'Unexpected federation transaction categories.';
    end if;
    alter table public.national_federation_transactions drop constraint national_federation_transactions_category_allowed;
    execute 'alter table public.national_federation_transactions add constraint national_federation_transactions_category_allowed '
      || 'check ((' || substring(v_check from 8 for length(v_check)-8) || ') or category = ''nations_cup_prize'')';
  end if;
end;
$category$;

create table if not exists public.nations_cup_federation_settlements (
  season_id uuid primary key references public.seasons(id),
  game_year integer not null check (game_year >= 6 and game_year % 4 <> 0),
  completed_heat_count integer not null check (completed_heat_count > 0),
  cancelled_heat_count integer not null check (cancelled_heat_count >= 0),
  participant_country_count integer not null check (participant_country_count >= 0),
  settled_day_number smallint not null check (settled_day_number between 1 and 28),
  computed_at timestamptz not null default now()
);
create table if not exists public.nations_cup_federation_prizes (
  season_id uuid not null references public.nations_cup_federation_settlements(season_id),
  country_id uuid not null references public.countries(id),
  division smallint not null check (division between 1 and 4),
  group_code text,
  pool_rank integer not null check (pool_rank > 0),
  completed_events smallint not null check (completed_events between 1 and 5),
  amount numeric(14,2) not null check (amount > 0),
  account_id uuid references public.national_federation_accounts(id),
  transaction_id uuid unique references public.national_federation_transactions(id),
  awarded_at timestamptz,
  primary key (season_id,country_id),
  check ((transaction_id is null and awarded_at is null) or
    (transaction_id is not null and awarded_at is not null and account_id is not null))
);
alter table public.nations_cup_federation_settlements enable row level security;
alter table public.nations_cup_federation_prizes enable row level security;
revoke all on public.nations_cup_federation_settlements, public.nations_cup_federation_prizes from public,anon,authenticated;
grant select on public.nations_cup_federation_settlements, public.nations_cup_federation_prizes to service_role;

-- Shared by the main settlement and by a later account opening. The snapshot,
-- unique transaction reference and current-season account are never replaced.
create or replace function private.claim_nations_cup_federation_prize(p_season_id uuid,p_country_id uuid)
returns boolean language plpgsql security definer set search_path = ''
set statement_timeout = '5s' set lock_timeout = '500ms' as $$
declare v_prize record; v_account uuid; v_transaction uuid; v_paid boolean := false; v_source text;
begin
  select prize.*,receipt.settled_day_number into v_prize
  from public.nations_cup_federation_prizes prize
  join public.nations_cup_federation_settlements receipt on receipt.season_id=prize.season_id
  join public.seasons season on season.id=prize.season_id and season.status='active'
    and season.game_year>=6 and season.game_year%4<>0
  where prize.season_id=p_season_id and prize.country_id=p_country_id for update of prize;
  if not found or v_prize.transaction_id is not null then return false; end if;
  select id into v_account from public.national_federation_accounts
    where season_id=p_season_id and country_id=p_country_id for update;
  if v_account is null then return false; end if;
  v_source:='nations-cup:'||p_season_id::text||':country:'||p_country_id::text||':federation:v1';
  insert into public.national_federation_transactions(account_id,day_number,amount,category,description,source_reference,metadata)
  values(v_account,v_prize.settled_day_number,v_prize.amount,'nations_cup_prize',
    'Nations Cup · prime finale à la fédération',v_source,
    jsonb_build_object('seasonId',p_season_id,'countryId',p_country_id,'division',v_prize.division,
      'groupCode',v_prize.group_code,'poolRank',v_prize.pool_rank,'completedEvents',v_prize.completed_events,'oneShot',true))
  on conflict(source_reference) do nothing returning id into v_transaction;
  if v_transaction is not null then
    update public.national_federation_accounts set balance=balance+v_prize.amount,updated_at=now() where id=v_account;
    v_paid:=true;
  else
    select id into strict v_transaction from public.national_federation_transactions
      where source_reference=v_source and account_id=v_account and amount=v_prize.amount and category='nations_cup_prize';
  end if;
  update public.nations_cup_federation_prizes set account_id=v_account,transaction_id=v_transaction,awarded_at=now()
    where season_id=p_season_id and country_id=p_country_id;
  return v_paid;
end;
$$;
revoke all on function private.claim_nations_cup_federation_prize(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function private.claim_nations_cup_prize_on_account_opening()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Historical openings do not even consult the new prize ledger.
  if new.source_game_year<5 then return new; end if;
  perform private.claim_nations_cup_federation_prize(new.season_id,new.country_id);
  return new;
end;
$$;
revoke all on function private.claim_nations_cup_prize_on_account_opening() from public,anon,authenticated,service_role;
drop trigger if exists claim_nations_cup_prize_on_account_opening on public.national_federation_accounts;
create trigger claim_nations_cup_prize_on_account_opening after insert on public.national_federation_accounts
for each row execute function private.claim_nations_cup_prize_on_account_opening();

create or replace function public.settle_nations_cup_federation_prizes(p_race_edition_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '5s' set lock_timeout = '500ms' as $$
declare
  v_season record; v_country record;
  v_heat_count integer; v_completed integer; v_cancelled integer; v_expected integer;
  v_day integer; v_participants integer; v_snapshot_count integer; v_paid integer := 0;
  v_cash numeric := 0; v_pending integer;
begin
  select s.id,s.game_year,s.status into v_season
  from public.race_editions e join public.seasons s on s.id=e.season_id
  join public.races r on r.id=e.race_id and r.competition_type='nations_cup'
  join public.national_federation_nations_cup_heats h on h.race_edition_id=e.id and h.season_id=s.id
  where e.id=p_race_edition_id;
  if not found or v_season.game_year < 6 or v_season.game_year % 4 = 0 then
    return jsonb_build_object('eligible',false,'reason','outside_s6_nations_cup');
  end if;
  if v_season.status <> 'active' then
    return jsonb_build_object('eligible',false,'reason','season_not_active');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nations-cup-federation-prizes:'||v_season.id::text,0));
  perform 1 from public.nations_cup_federation_settlements where season_id=v_season.id;
  if not found then
    -- The expected matrix comes from the season's frozen pools, not today's UCI rank.
    with pools as (select distinct division,group_code from public.national_federation_nations_cup_assignments where season_id=v_season.id)
    select count(*)::integer*5 into v_expected from pools;
    select count(*)::integer,count(*) filter(where e.status='completed')::integer,
      count(*) filter(where e.status='cancelled')::integer into v_heat_count,v_completed,v_cancelled
    from public.national_federation_nations_cup_heats h join public.race_editions e on e.id=h.race_edition_id and e.season_id=v_season.id
    join public.races r on r.id=e.race_id and r.competition_type='nations_cup'
    where h.season_id=v_season.id;
    if v_expected=0 or v_heat_count<>v_expected or v_completed+v_cancelled<>v_expected then
      return jsonb_build_object('eligible',true,'ready',false,'reason','heats_not_terminal');
    end if;
    if exists (
      with pools as (select distinct division,group_code from public.national_federation_nations_cup_assignments where season_id=v_season.id),
      slots(slot_key) as (values('nc-mountain'),('nc-hills'),('nc-sprint'),('nc-cobbles'),('nc-time-trial'))
      select 1 from pools p cross join slots s where not exists (
        select 1 from public.national_federation_nations_cup_heats h where h.season_id=v_season.id
          and h.division=p.division and h.group_code is not distinct from p.group_code and h.slot_key=s.slot_key)
    ) then return jsonb_build_object('eligible',true,'ready',false,'reason','incomplete_heat_matrix'); end if;
    if v_completed=0 then return jsonb_build_object('eligible',true,'ready',false,'reason','no_homologated_heat'); end if;
    if exists(select 1 from public.national_federation_nations_cup_heats h
      join public.race_editions e on e.id=h.race_edition_id and e.status='cancelled'
      join public.race_results rr on rr.race_edition_id=e.id and rr.status='classified'
      where h.season_id=v_season.id) then raise exception 'Cancelled Nations Cup heat contains classified results.'; end if;
    if exists (
      select 1 from public.national_federation_nations_cup_heats h join public.race_editions e on e.id=h.race_edition_id
      where h.season_id=v_season.id and e.status='completed' and (
        not exists(select 1 from public.stages t where t.race_edition_id=e.id)
        or exists(select 1 from public.stages t left join public.season_days d on d.id=t.season_day_id and d.season_id=v_season.id
          where t.race_edition_id=e.id and (t.status<>'completed' or t.departure_at is null or t.departure_at>now() or d.id is null))
        or exists(select 1 from public.stage_results sr join public.stages t on t.id=sr.stage_id where t.race_edition_id=e.id
          and not exists(select 1 from public.race_results rr where rr.race_edition_id=e.id and rr.race_roster_id=sr.race_roster_id)))
    ) then return jsonb_build_object('eligible',true,'ready',false,'reason','results_not_homologated'); end if;

    -- Only valid official selections in the season's frozen pool may receive a prize.
    if exists (
      select 1 from public.national_federation_nations_cup_heats h
      join public.race_editions e on e.id=h.race_edition_id and e.status='completed'
      join public.race_results rr on rr.race_edition_id=e.id and rr.status='classified' and rr.final_rank>0
      join public.race_rosters roster on roster.id=rr.race_roster_id
      left join public.national_federation_selection_race_links link on link.race_registration_id=roster.race_registration_id and link.race_edition_id=e.id
      left join public.national_federation_selection_lists selection on selection.id=link.selection_list_id and selection.season_id=v_season.id
      left join public.national_federation_nations_cup_assignments a on a.season_id=v_season.id and a.country_id=selection.country_id
      where h.season_id=v_season.id and (selection.id is null or a.country_id is null
        or a.division<>h.division or a.group_code is distinct from h.group_code)
    ) then raise exception 'Nations Cup selection country is inconsistent; federation prizes were not paid.'; end if;

    select max(d.day_number)::integer into v_day from public.national_federation_nations_cup_heats h
    join public.race_editions e on e.id=h.race_edition_id and e.status='completed'
    join public.stages t on t.race_edition_id=e.id
    join public.season_days d on d.id=t.season_day_id and d.season_id=v_season.id where h.season_id=v_season.id;
    select count(distinct selection.country_id)::integer into v_participants
    from public.national_federation_nations_cup_heats h
    join public.race_editions e on e.id=h.race_edition_id and e.status='completed'
    join public.race_results rr on rr.race_edition_id=e.id and rr.status='classified' and rr.final_rank>0
    join public.race_rosters roster on roster.id=rr.race_roster_id
    join public.national_federation_selection_race_links link on link.race_registration_id=roster.race_registration_id and link.race_edition_id=e.id
    join public.national_federation_selection_lists selection on selection.id=link.selection_list_id and selection.season_id=v_season.id
    where h.season_id=v_season.id;
    insert into public.nations_cup_federation_settlements(season_id,game_year,completed_heat_count,cancelled_heat_count,participant_country_count,settled_day_number)
    values(v_season.id,v_season.game_year,v_completed,v_cancelled,v_participants,v_day);
    with participation as (
      select selection.country_id,count(distinct h.slot_key)::integer as completed_events
      from public.national_federation_nations_cup_heats h
      join public.race_editions e on e.id=h.race_edition_id and e.status='completed'
      join public.race_results rr on rr.race_edition_id=e.id and rr.status='classified' and rr.final_rank>0
      join public.race_rosters roster on roster.id=rr.race_roster_id
      join public.national_federation_selection_race_links link on link.race_registration_id=roster.race_registration_id and link.race_edition_id=e.id
      join public.national_federation_selection_lists selection on selection.id=link.selection_list_id and selection.season_id=v_season.id
      where h.season_id=v_season.id group by selection.country_id
    ), ranked as materialized (select * from public.get_national_federation_nations_cup_standings(v_season.id))
    insert into public.nations_cup_federation_prizes(season_id,country_id,division,group_code,pool_rank,completed_events,amount)
    select v_season.id,s.country_id,s.division,s.group_code,
      case when s.group_code is null then s.division_rank else s.group_rank end,p.completed_events,
      private.calculate_nations_cup_federation_prize(s.division,case when s.group_code is null then s.division_rank else s.group_rank end,p.completed_events)
    from ranked s join participation p on p.country_id=s.country_id
    join public.national_federation_nations_cup_assignments a on a.country_id=s.country_id and a.season_id=v_season.id
      and a.division=s.division and a.group_code is not distinct from s.group_code;
    get diagnostics v_snapshot_count=row_count;
    if v_snapshot_count<>v_participants then raise exception 'Nations Cup final standing snapshot is incomplete.'; end if;
  end if;

  for v_country in select prize.* from public.nations_cup_federation_prizes prize
    join public.national_federation_accounts account on account.season_id=prize.season_id and account.country_id=prize.country_id
    where prize.season_id=v_season.id and prize.transaction_id is null order by prize.country_id for update of prize
  loop
    if private.claim_nations_cup_federation_prize(v_season.id,v_country.country_id) then
      v_paid:=v_paid+1; v_cash:=v_cash+v_country.amount;
    end if;
  end loop;
  select count(*)::integer into v_pending from public.nations_cup_federation_prizes where season_id=v_season.id and transaction_id is null;
  return jsonb_build_object('eligible',true,'ready',true,'seasonId',v_season.id,'paidCount',v_paid,'cashAwarded',v_cash,'pendingAccountCount',v_pending);
end;
$$;
revoke all on function public.settle_nations_cup_federation_prizes(uuid) from public,anon,authenticated;
grant execute on function public.settle_nations_cup_federation_prizes(uuid) to service_role;

notify pgrst,'reload schema';
commit;
