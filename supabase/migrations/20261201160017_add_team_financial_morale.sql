begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';
set local application_name = 'cyclostratege-financial-morale-20261201';

-- Keep every existing morale source and the shared event writer's ACL. No
-- historic morale rows are scanned or rewritten and no gameplay is settled.
do $source$
declare v_definition text; v_expression text; v_anchor text := '''manual_adjustment''';
begin
  v_definition := replace(pg_get_functiondef(
    'public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure), chr(13), '');
  select pg_get_expr(conbin, conrelid) into v_expression from pg_constraint
    where conrelid = 'public.rider_morale_events'::regclass
      and conname = 'rider_morale_events_source_allowed';
  if v_expression is null or position('manual_adjustment' in v_expression) = 0
    or (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 1
    or position('financial_anxiety' in v_definition) > 0 then
    raise exception 'Unexpected rider morale source definition.';
  end if;
  execute replace(v_definition, v_anchor, v_anchor || ', ''financial_anxiety''');
  alter table public.rider_morale_events drop constraint rider_morale_events_source_allowed;
  execute 'alter table public.rider_morale_events add constraint rider_morale_events_source_allowed check (('
    || v_expression || ') or source_type = ''financial_anxiety'') not valid';
end;
$source$;

-- Reuse the exact existing DF entitlement rules without posting any money.
-- The counterpart includes overdue scheduled payments; its caller discards
-- every future forecast. Existing receipts still win, including cancellations.
do $due_credits$
declare v_definition text;
  v_name text := 'private.get_team_financial_director_projection(';
  v_anchor text := 'tx.day_number >= df.current_day_number';
begin
  v_definition := replace(pg_get_functiondef(
    'private.get_team_financial_director_projection(uuid)'::regprocedure), chr(13), '');
  if (length(v_definition)-length(replace(v_definition,v_name,'')))/length(v_name) <> 1
    or (length(v_definition)-length(replace(v_definition,v_anchor,'')))/length(v_anchor) <> 1 then
    raise exception 'Unexpected financial director projection definition.';
  end if;
  execute replace(replace(v_definition,v_name,'private.get_team_financial_morale_due_credits('),
    v_anchor,'tx.day_number <= df.current_day_number');
end;
$due_credits$;
revoke all on function private.get_team_financial_morale_due_credits(uuid)
  from public, anon, authenticated, service_role;

create table private.team_financial_morale_control (
  singleton boolean primary key default true check (singleton),
  effective_from_date date not null,
  last_assessed_date date
);
-- Start tomorrow: deployment never reconstructs an existing team's old debt.
insert into private.team_financial_morale_control(singleton, effective_from_date)
values (true, (now() at time zone 'Europe/Paris')::date + 1);

create table private.team_financial_morale_states (
  team_id uuid primary key references public.teams(id) on delete cascade,
  last_assessed_date date not null,
  consecutive_days integer not null check (consecutive_days >= 0),
  episode_started_on date
);
create table private.rider_financial_morale_debits (
  rider_id uuid not null references public.riders(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  applied_debit numeric(5,2) not null default 0 check (applied_debit between 0 and 12),
  primary key (rider_id, season_id)
);
alter table private.team_financial_morale_control enable row level security;
alter table private.team_financial_morale_states enable row level security;
alter table private.rider_financial_morale_debits enable row level security;
revoke all on private.team_financial_morale_control,
  private.team_financial_morale_states, private.rider_financial_morale_debits
  from public, anon, authenticated, service_role;

create function private.settle_team_financial_morale(p_now timestamptz)
returns jsonb
language plpgsql security definer set search_path = ''
set lock_timeout = '500ms' set statement_timeout = '12s'
as $$
declare
  v_date date := (p_now at time zone 'Europe/Paris')::date;
  v_control private.team_financial_morale_control%rowtype;
  v_previous private.team_financial_morale_states%rowtype;
  v_day record;
  v_team record;
  v_rider record;
  v_streak integer;
  v_episode date;
  v_delta integer;
  v_debit numeric;
  v_result jsonb;
  v_applied numeric;
  v_team_count integer := 0;
  v_rider_count integer := 0;
  v_message_count integer := 0;
begin
  -- Reuse the maintenance clock. Most calls do only this singleton lookup;
  -- there is never a per-page settlement or repeated daily ledger scan.
  select * into v_control from private.team_financial_morale_control where singleton;
  if p_now is null or (p_now at time zone 'Europe/Paris')::time < time '08:00'
    or v_date < v_control.effective_from_date
    or v_control.last_assessed_date >= v_date then
    return jsonb_build_object('assessed', false);
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('team-financial-morale-daily', 0)) then
    return jsonb_build_object('assessed', false, 'busy', true);
  end if;
  select * into v_control from private.team_financial_morale_control where singleton for update;
  if v_control.last_assessed_date >= v_date then
    return jsonb_build_object('assessed', false);
  end if;

  -- Calendar dates avoid stale day counters and work across season boundaries.
  select season.id as season_id, season.game_year, day.id as season_day_id, day.day_number
  into v_day
  from public.seasons season join public.season_days day on day.season_id = season.id
  where season.status = 'active' and day.calendar_date = v_date;
  if v_day.season_id is null then return jsonb_build_object('assessed', false); end if;

  -- Canonical amateur status is the absence of an active principal sponsor,
  -- exactly as in get_current_team_race_access_context(). Division alone is
  -- insufficient: a newly professional team may still be in the amateur tier.
  update private.team_financial_morale_states state
  set consecutive_days = 0, episode_started_on = null, last_assessed_date = v_date
  where not exists (
    select 1 from public.team_sponsor_contracts contract
    where contract.team_id = state.team_id and contract.role = 'principal' and contract.status = 'active'
  );

  for v_team in
    with base_balances as (
    select team.id as team_id, team_season.opening_cash_balance
      + coalesce(sum(transaction.amount) filter (
          where transaction.status = 'posted'
            or (transaction.status = 'pending' and transaction.day_number <= v_day.day_number)
        ), 0) as raw_balance, team_season.id as team_season_id
    from public.teams team
    join public.team_seasons team_season on team_season.team_id = team.id
      and team_season.season_id = v_day.season_id and team_season.status = 'active'
    left join public.team_finance_transactions transaction on transaction.team_season_id = team_season.id
    where team.status = 'active' and exists (
      select 1 from public.team_sponsor_contracts sponsor
      where sponsor.team_id = team.id and sponsor.role = 'principal' and sponsor.status = 'active'
    )
    group by team.id, team_season.id, team_season.opening_cash_balance
    )
    -- Credits can only rescue a deficit. Solvent clubs do not need any staff
    -- entitlement lookup; the cheap grouped balance already exempts them.
    select base.team_id, base.raw_balance + case when base.raw_balance <= -10000 then coalesce((
      select sum(credit.amount) from private.get_team_financial_morale_due_credits(base.team_season_id) credit
      where credit.day_number <= v_day.day_number
    ), 0) else 0 end as balance
    from base_balances base order by base.team_id
  loop
    v_team_count := v_team_count + 1;
    select * into v_previous from private.team_financial_morale_states where team_id = v_team.team_id;
    v_streak := case when v_team.balance > -10000 then 0
      when v_previous.last_assessed_date = v_date - 1 then v_previous.consecutive_days + 1
      else 1 end;
    v_episode := case when v_streak = 0 then null when v_streak = 1 then v_date
      else v_previous.episode_started_on end;
    insert into private.team_financial_morale_states(team_id,last_assessed_date,consecutive_days,episode_started_on)
    values(v_team.team_id,v_date,v_streak,v_episode)
    on conflict(team_id) do update set last_assessed_date = excluded.last_assessed_date,
      consecutive_days = excluded.consecutive_days, episode_started_on = excluded.episode_started_on;

    if v_streak = 1 then
      v_message_count := v_message_count + private.create_team_operational_message(
        v_team.team_id, 'system', 'Direction financière', 'Le découvert inquiète les coureurs',
        'Résorbez le découvert pour protéger le moral de votre effectif.',
        'Votre découvert atteint au moins 10 000 €. Si cette situation dure trois journées consécutives, '
          || 'vos coureurs perdront du moral, puis de nouveau tous les trois jours : −1 point entre 10 000 € '
          || 'et moins de 50 000 € de découvert, −2 entre 50 000 € et moins de 150 000 €, −3 à partir de '
          || '150 000 €. La perte est plafonnée à 12 points par coureur et par saison. Les équipes amateurs '
          || 'sont exemptées. Le contrôle a lieu après 8 h, en tenant compte des échéances dues du jour. '
          || 'Un découvert inférieur à 10 000 € interrompt cette inquiétude.',
        '/jeu/finances', 'Voir les finances',
        'financial-anxiety-warning:' || v_team.team_id::text || ':' || v_episode::text,
        true, p_now
      );
    end if;
    if v_streak = 0 or v_streak % 3 <> 0 then continue; end if;
    v_delta := case when v_team.balance <= -150000 then 3 when v_team.balance <= -50000 then 2 else 1 end;

    for v_rider in
      select distinct contract.rider_id from public.rider_contracts contract
      join public.seasons first_season on first_season.id = contract.start_season_id
      join public.seasons last_season on last_season.id = contract.end_season_id
      where contract.team_id = v_team.team_id and contract.status = 'active'
        and first_season.game_year <= v_day.game_year and last_season.game_year >= v_day.game_year
      order by contract.rider_id
    loop
      -- Share the writer's rider lock. The cap survives transfers, recovery of
      -- the balance and concurrent morale changes; only actual losses count.
      perform pg_advisory_xact_lock(hashtextextended(v_rider.rider_id::text, 0));
      insert into private.rider_financial_morale_debits(rider_id,season_id)
      values(v_rider.rider_id,v_day.season_id) on conflict do nothing;
      select applied_debit into v_debit from private.rider_financial_morale_debits
      where rider_id = v_rider.rider_id and season_id = v_day.season_id for update;
      if v_debit >= 12 then continue; end if;
      v_result := public.apply_rider_morale_event(
        v_rider.rider_id, v_day.season_day_id, 'financial_anxiety',
        'financial-anxiety:' || v_day.season_id::text || ':' || v_date::text,
        -least(v_delta::numeric, 12 - v_debit),
        'Inquiétude salariale : difficultés financières persistantes de l’équipe',
        jsonb_build_object('teamId',v_team.team_id,'seasonId',v_day.season_id,
          'consecutiveDays',v_streak,'overdraftAmount',-v_team.balance,
          'seasonCap',12,'seasonDebitBefore',v_debit)
      );
      if not coalesce((v_result ->> 'alreadyApplied')::boolean, false) then
        v_applied := greatest(0, -coalesce((v_result ->> 'appliedDelta')::numeric, 0));
        update private.rider_financial_morale_debits set applied_debit = applied_debit + v_applied
        where rider_id = v_rider.rider_id and season_id = v_day.season_id;
        v_rider_count := v_rider_count + 1;
      end if;
    end loop;
  end loop;
  update private.team_financial_morale_control set last_assessed_date = v_date where singleton;
  return jsonb_build_object('assessed',true,'date',v_date,'teams',v_team_count,
    'riders',v_rider_count,'warnings',v_message_count);
end;
$$;
revoke all on function private.settle_team_financial_morale(timestamptz)
  from public, anon, authenticated, service_role;

create function public.settle_due_team_financial_morale()
returns jsonb
language sql security definer set search_path = ''
set lock_timeout = '500ms' set statement_timeout = '12s'
as $$ select private.settle_team_financial_morale(now()); $$;
revoke all on function public.settle_due_team_financial_morale() from public, anon, authenticated;
grant execute on function public.settle_due_team_financial_morale() to service_role;

comment on function public.settle_due_team_financial_morale() is
  'Contrôle quotidien après 8 h de Paris, sans rétroactivité : 3 jours de découvert ≥10k€, −1/2/3 tous les 3 jours, plafond réel −12 par coureur/saison, amateurs exemptés.';
notify pgrst, 'reload schema';
commit;
