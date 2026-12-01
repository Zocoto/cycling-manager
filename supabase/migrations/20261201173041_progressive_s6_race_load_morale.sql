begin;
set local application_name = 's6-progressive-race-load-morale-install';
set local statement_timeout = '5s';
set local lock_timeout = '500ms';

-- Install before the first S6 start. Historical S5 counters, slots, events and
-- morale must stay untouched; old untracked losses cannot be reconstructed.
-- The lock also prevents a result trigger from racing this prerequisite.
lock table public.rider_season_ratings in share row exclusive mode;
do $require_unstarted_s6$
begin
  if exists (
    select 1
    from public.seasons as season
    join public.rider_season_ratings as rating on rating.season_id=season.id
    where season.game_year>=6
      and (rating.season_race_days<>0 or rating.race_load_morale_debit<>0)
  ) then
    raise exception 'S6 race-load migration requires no existing S6+ race days; review required';
  end if;
end;
$require_unstarted_s6$;

-- Sum marginal bands, never multiply all excess starts by the current rate.
-- S5 retains its original, stricter cap inside the unchanged S5 function.
alter table public.rider_season_ratings
  alter column race_load_morale_debit type numeric(8,2),
  drop constraint rider_season_race_load_valid,
  add constraint rider_season_race_load_valid check (
    season_race_days>=0 and race_load_morale_debit>=0
    and race_load_morale_debit <=
      least(greatest(season_race_days::numeric-30,0),5)
      + 2*least(greatest(season_race_days::numeric-35,0),5)
      + 3*least(greatest(season_race_days::numeric-40,0),5)
      + 4*least(greatest(season_race_days::numeric-45,0),5)
      + 5*greatest(season_race_days::numeric-50,0)
  );

-- Every S6 start gets an identity, including free and fully clipped starts.
-- No FK to stage_results: its AFTER DELETE trigger still needs this record.
-- The stable order survives transfers and result/roster remaps. Corrections
-- only need the first 50 surviving slots, not a rescan of sporting results.
create table private.rider_s6_race_load_slots (
  rider_id uuid not null,
  season_id uuid not null,
  stage_result_id uuid not null,
  slot_order bigint generated always as identity,
  is_bonus boolean not null,
  nominal_delta numeric(3,2) not null,
  applied_delta numeric(3,2) not null,
  primary key (rider_id,season_id,stage_result_id),
  foreign key (rider_id,season_id)
    references public.rider_season_ratings(rider_id,season_id) on delete cascade,
  constraint rider_s6_race_load_slots_delta_valid check (
    (is_bonus and nominal_delta in (0,0.5)
      and applied_delta between 0 and nominal_delta)
    or (not is_bonus and nominal_delta in (0,-1,-2,-3,-4,-5)
      and applied_delta between nominal_delta and 0)
  )
);
create index rider_s6_race_load_slots_order_idx
  on private.rider_s6_race_load_slots (rider_id,season_id,slot_order);
revoke all on private.rider_s6_race_load_slots from public,anon,authenticated,service_role;

-- The official writer replaces one stage with DELETE + INSERT. Keep starts
-- present in both versions as the same participation, even if result/roster
-- UUIDs change: refunding then charging again is not neutral at 0/100.
-- Only private helpers can create this transaction-scoped, stage-local context.
create table private.s6_race_load_replacement_starts (
  transaction_id xid8 not null,
  stage_id uuid not null,
  rider_id uuid not null,
  old_stage_result_id uuid not null,
  primary key (transaction_id,stage_id,rider_id,old_stage_result_id)
);
revoke all on private.s6_race_load_replacement_starts from public,anon,authenticated,service_role;

create function private.prepare_s6_race_load_replacement(p_stage_id uuid,p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_season_id uuid;
begin
  select edition.season_id into v_season_id
  from public.stages as stage
  join public.race_editions as edition on edition.id=stage.race_edition_id
  join public.seasons as season on season.id=edition.season_id
  where stage.id=p_stage_id and season.game_year>=6;
  if not found then return; end if;

  -- The official writer already holds its stage advisory lock before calling
  -- us. Pair only surviving starts, never DNS. Ordinals also handle repeated
  -- rider identities on different rosters without suppressing a real change.
  with old_starts as (
    select result.id,roster.rider_id,
      row_number() over (partition by roster.rider_id order by result.id) as ordinal
    from public.stage_results as result
    join public.race_rosters as roster on roster.id=result.race_roster_id
    join private.rider_s6_race_load_slots as slot
      on slot.rider_id=roster.rider_id and slot.season_id=v_season_id
        and slot.stage_result_id=result.id
    where result.stage_id=p_stage_id and result.status<>'did_not_start'
  ), new_starts as (
    select roster.rider_id,
      row_number() over (partition by roster.rider_id order by payload.race_roster_id) as ordinal
    from jsonb_to_recordset(p_rows) as payload (race_roster_id uuid,status text)
    join public.race_rosters as roster on roster.id=payload.race_roster_id
    where payload.status<>'did_not_start'
  )
  insert into private.s6_race_load_replacement_starts (
    transaction_id,stage_id,rider_id,old_stage_result_id
  )
  select pg_current_xact_id(),p_stage_id,old_start.rider_id,old_start.id
  from old_starts as old_start join new_starts as new_start
    on new_start.rider_id=old_start.rider_id and new_start.ordinal=old_start.ordinal;
end;
$$;

create function private.finish_s6_race_load_replacement(p_stage_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.s6_race_load_replacement_starts
  where transaction_id=pg_current_xact_id() and stage_id=p_stage_id;
end;
$$;

-- Preserve the installed S5 implementation and its ACL verbatim. The existing
-- participation trigger keeps calling the same five-argument entry point.
alter function private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)
  rename to adjust_rider_season_race_load_s5;

create function private.adjust_rider_season_race_load(
  p_rider_id uuid,p_season_id uuid,p_stage_id uuid,p_stage_result_id uuid,p_delta integer
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_season record;
  v_rating record;
  v_slot private.rider_s6_race_load_slots%rowtype;
  v_boundary record;
  v_days integer;
  v_bonus boolean := false;
  v_nominal numeric := 0;
  v_delta numeric := 0;
  v_applied numeric := 0;
  v_refund numeric := 0;
  v_debit_consumed numeric := 0;
  v_boundary_nominal numeric;
  v_boundary_applied numeric;
  v_day_id uuid;
  v_event jsonb;
  v_replaced_result_id uuid;
  v_reused_start boolean;
begin
  select game_year,status,current_day_number into v_season
  from public.seasons where id=p_season_id;
  if coalesce(v_season.game_year,0)<5 or p_delta not in (-1,1) then return; end if;
  if v_season.game_year<6 then
    perform private.adjust_rider_season_race_load_s5(
      p_rider_id,p_season_id,p_stage_id,p_stage_result_id,p_delta
    );
    return;
  end if;

  -- Match the morale engine's rider lock; transfers keep the rider/season key.
  perform pg_advisory_xact_lock(hashtextextended(p_rider_id::text,0));
  select season_race_days,race_load_morale_debit into v_rating
  from public.rider_season_ratings
  where rider_id=p_rider_id and season_id=p_season_id for update;
  -- Archived/purged ratings must never prevent an official result from saving.
  if not found then return; end if;

  if p_delta=-1 then
    if exists (
      select 1 from private.s6_race_load_replacement_starts
      where transaction_id=pg_current_xact_id() and stage_id=p_stage_id
        and rider_id=p_rider_id and old_stage_result_id=p_stage_result_id
    ) then return; end if;
  else
    select old_stage_result_id into v_replaced_result_id
    from private.s6_race_load_replacement_starts
    where transaction_id=pg_current_xact_id() and stage_id=p_stage_id and rider_id=p_rider_id
    order by old_stage_result_id limit 1 for update;
    if found then
      update private.rider_s6_race_load_slots set stage_result_id=p_stage_result_id
      where rider_id=p_rider_id and season_id=p_season_id and stage_result_id=v_replaced_result_id;
      v_reused_start := found;
      delete from private.s6_race_load_replacement_starts
      where transaction_id=pg_current_xact_id() and stage_id=p_stage_id
        and rider_id=p_rider_id and old_stage_result_id=v_replaced_result_id;
      -- A direct correction outside the official stage lock may have removed
      -- the old participation meanwhile. Then this is a real new start.
      if v_reused_start then return; end if;
    end if;
  end if;

  select * into v_slot
  from private.rider_s6_race_load_slots
  where rider_id=p_rider_id and season_id=p_season_id and stage_result_id=p_stage_result_id;
  if p_delta=1 then
    -- In addition to the trigger's upsert/remap guard, the ledger makes a
    -- replay of the same participation a no-op, including fully clipped days.
    if found then return; end if;
    v_days := v_rating.season_race_days+1;
    select exists (
      select 1
      from public.rider_special_abilities as ability
      join public.stages as stage on stage.id=p_stage_id
      where ability.rider_id=p_rider_id and ability.ability_code='etapovore'
        and ability.unlocked_at<=stage.departure_at
    ) into v_bonus;
    v_nominal := case when v_days<=30 then 0 when v_bonus then 0.5
      else -least(5,1+(v_days-31)/5) end;
    v_delta := v_nominal;
  else
    -- There is nothing to undo when the start never had a rating/ledger row.
    if not found then return; end if;
    v_days := greatest(0,v_rating.season_race_days-1);
    v_bonus := v_slot.is_bonus;
    v_nominal := v_slot.nominal_delta;
    v_delta := -v_slot.applied_delta;
    v_debit_consumed := -least(v_slot.applied_delta,0);
    delete from private.rider_s6_race_load_slots
    where rider_id=p_rider_id and season_id=p_season_id and stage_result_id=p_stage_result_id;

    -- Removing an earlier start shifts only these five marginal boundaries.
    -- Fetch a bounded prefix through the rider/season/order index. A bonus is
    -- fixed at departure; acquiring the talent later never rewrites old days.
    for v_boundary in
      select numbered.*
      from (
        select slot.*,row_number() over (order by slot.slot_order) as race_day
        from private.rider_s6_race_load_slots as slot
        where slot.rider_id=p_rider_id and slot.season_id=p_season_id
        order by slot.slot_order
        limit 50
      ) as numbered
      where numbered.race_day in (30,35,40,45,50)
        and numbered.slot_order>v_slot.slot_order
      order by numbered.slot_order
    loop
      v_boundary_nominal := case when v_boundary.race_day<=30 then 0
        when v_boundary.is_bonus then 0.5
        else -least(5,1+(v_boundary.race_day::integer-31)/5) end;
      if v_boundary.is_bonus then
        v_boundary_applied := least(v_boundary.applied_delta,v_boundary_nominal);
        v_delta := v_delta+v_boundary_applied-v_boundary.applied_delta;
      else
        -- Refund only the portion really debited at this boundary. Consuming
        -- it even when the refund hits 100 prevents banking a future reward.
        -- A -5 request clipped to an actual -2 remains -2 when the band
        -- becomes -4: the forgiven point was never taken from the rider.
        v_boundary_applied := greatest(v_boundary.applied_delta,v_boundary_nominal);
        v_refund := v_boundary_applied-v_boundary.applied_delta;
        v_delta := v_delta+v_refund;
        v_debit_consumed := v_debit_consumed+v_refund;
      end if;
      update private.rider_s6_race_load_slots
      set nominal_delta=v_boundary_nominal,applied_delta=v_boundary_applied
      where rider_id=p_rider_id and season_id=p_season_id
        and stage_result_id=v_boundary.stage_result_id;
    end loop;
  end if;

  -- One net event per correction avoids order-dependent clipping when an
  -- Étapovore bonus removal and an ordinary boundary refund happen together.
  -- Sealed seasons retain their morale; their counters/ledger still converge.
  if v_season.status='active' and v_delta<>0 then
    select id into v_day_id from public.season_days
    where season_id=p_season_id and day_number=coalesce(v_season.current_day_number,1);
    if v_day_id is not null then
      v_event := public.apply_rider_morale_event(
        p_rider_id,v_day_id,'race_load',gen_random_uuid()::text,v_delta,
        case when p_delta=-1 then 'Correction des jours de course — charge marginale ajustée'
          when v_bonus then 'Étapovore — '||v_days||' JDC cette saison (seuil : 30)'
          else 'Calendrier surchargé — '||v_days||' JDC cette saison (malus marginal : '
            ||(-v_nominal)||')' end,
        jsonb_build_object('seasonId',p_season_id,'stageId',p_stage_id,
          'stageResultId',p_stage_result_id,'raceDaysBefore',v_rating.season_race_days,
          'raceDaysAfter',v_days,'threshold',30,'nominalDelta',v_nominal,
          'ruleVersion',case when v_bonus then 's6-etapovore-v1' else 's6-progressive-race-load-v1' end)
      );
      v_applied := coalesce((v_event->>'appliedDelta')::numeric,0);
    end if;
  end if;

  if p_delta=1 then
    insert into private.rider_s6_race_load_slots (
      rider_id,season_id,stage_result_id,is_bonus,nominal_delta,applied_delta
    ) values (p_rider_id,p_season_id,p_stage_result_id,v_bonus,v_nominal,v_applied);
  end if;
  update public.rider_season_ratings
  set season_race_days=v_days,
    race_load_morale_debit=greatest(0,v_rating.race_load_morale_debit
      -v_debit_consumed-case when p_delta=1 then least(v_applied,0) else 0 end)
  where rider_id=p_rider_id and season_id=p_season_id;
end;
$$;

-- Insert two calls into the reviewed writer, preserving its grants, stage
-- serialization, DELETE/INSERT ordering and every result/equipment projection.
-- Refuse an unfamiliar writer instead of silently patching the wrong code.
do $preserve_official_replacements$
declare
  v_definition text := replace(
    pg_get_functiondef('public.replace_official_stage_results(uuid,jsonb)'::regprocedure),chr(13),''
  );
  v_delete constant text := E'  delete from public.stage_results\n  where stage_id = p_stage_id;';
  v_finish constant text := E'    updated_at timestamptz\n  );\nend;';
begin
  if (length(v_definition)-length(replace(v_definition,v_delete,'')))<>length(v_delete)
    or (length(v_definition)-length(replace(v_definition,v_finish,'')))<>length(v_finish)
    or position('replace-official-stage-results:' in v_definition)=0
    or position('replace-official-stage-results:' in v_definition)>position(v_delete in v_definition) then
    raise exception 'Unexpected official result writer; review S6 race-load integration';
  end if;
  execute replace(replace(v_definition,
    v_delete,E'  perform private.prepare_s6_race_load_replacement(p_stage_id,p_rows);\n\n'||v_delete),
    v_finish,E'    updated_at timestamptz\n  );\n  perform private.finish_s6_race_load_replacement(p_stage_id);\nend;');
end;
$preserve_official_replacements$;

revoke all on function private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)
  from public,anon,authenticated,service_role;
revoke all on function private.adjust_rider_season_race_load_s5(uuid,uuid,uuid,uuid,integer)
  from public,anon,authenticated,service_role;
revoke all on function private.prepare_s6_race_load_replacement(uuid,jsonb)
  from public,anon,authenticated,service_role;
revoke all on function private.finish_s6_race_load_replacement(uuid)
  from public,anon,authenticated,service_role;
comment on table private.rider_s6_race_load_slots is
  'S6+ participation ledger: marginal bands, departure-time Etapovore, actual clipped deltas and bounded correction of shifted bands.';
comment on column public.rider_season_ratings.race_load_morale_debit is
  'Outstanding actual race-load losses; S5 -1 beyond 30, S6+ marginal -1/-2/-3/-4/-5 bands of five starts beyond 30. Bonuses excluded.';

notify pgrst,'reload schema';
commit;
