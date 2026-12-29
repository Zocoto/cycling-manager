begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 's7-giro-reconnaissance';

-- The earliest reconnaissance booked on J1 runs on J2 and J3. Leave the
-- national championships on J8 and resume the same tour, with the same IDs.
create or replace function private.elite_stage_calendar_day(
  p_year integer, p_slug text, p_start integer, p_stage integer
) returns integer language sql immutable strict set search_path = '' as $$
  select p_start + (p_stage - 1) / 2
    + case when p_year >= 7 and p_slug = 'corsa-delle-regioni' and p_stage >= 9 then 1 else 0 end;
$$;
revoke all on function private.elite_stage_calendar_day(integer,text,integer,integer)
  from public, anon, authenticated;

-- Preserve the existing federation and season-specific rules. Fail closed if
-- another release has changed any of the expressions used by the scheduler.
create function pg_temp.patch_giro_calendar(p_proc regprocedure, p_old text, p_new text)
returns void language plpgsql set search_path = '' as $$
declare definition text := replace(pg_get_functiondef(p_proc),chr(13),'');
begin
  if cardinality(string_to_array(definition,p_old)) <> 2 then
    raise exception 'Unexpected calendar definition for % at %', p_proc,p_old;
  end if;
  execute replace(definition,p_old,p_new);
end;
$$;

do $schedule$
begin
  perform pg_temp.patch_giro_calendar('private.long_season_elite_targets()'::regprocedure,
    $a$('corsa-delle-regioni',2)$a$, $a$('corsa-delle-regioni',4)$a$);
  perform pg_temp.patch_giro_calendar('private.long_season_elite_targets()'::regprocedure,
    $a$('mur-de-catalogne',9), ('desert-to-sky-classic',10)$a$,
    $a$('mur-de-catalogne',3), ('desert-to-sky-classic',2)$a$);
  -- Reuse the opening 14:00 slot, leaving Cime du Tyrol at 18:00.
  perform pg_temp.patch_giro_calendar('private.elite_calendar_plan_for_year(integer)'::regprocedure,
    'plan.first_slot, plan.stage_count,',
    $a$case when p_game_year >= 7 and plan.slug='desert-to-sky-classic' then 'early' else plan.first_slot end, plan.stage_count,$a$);

  perform pg_temp.patch_giro_calendar('public.enforce_international_elite_stage_calendar()'::regprocedure,
    'plan.start_day + case when plan.stage_count > 1 then (new.stage_number-1)/2 else 0 end',
    'private.elite_stage_calendar_day(v_game_year,plan.slug,plan.start_day,case when plan.stage_count > 1 then new.stage_number else 1 end)');
  perform pg_temp.patch_giro_calendar('private.apply_s5_elite_calendar(uuid)'::regprocedure,
    'v_plan.start_day+(v_profile.n-1)/2',
    'private.elite_stage_calendar_day(v_year,v_plan.slug,v_plan.start_day,v_profile.n::integer)');
  perform pg_temp.patch_giro_calendar('private.apply_s5_elite_calendar(uuid)'::regprocedure,
    'v_plan.start_day+case when v_plan.stage_count>1 then (t.stage_number-1)/2 else 0 end',
    'private.elite_stage_calendar_day(v_year,v_plan.slug,v_plan.start_day,case when v_plan.stage_count>1 then t.stage_number else 1 end)');

  -- The generic half-day compactor must not compress away the Giro rest day.
  -- Its stages are placed by the Elite trigger above on insertion / edits.
  perform pg_temp.patch_giro_calendar('public.compact_planned_stage_races(uuid)'::regprocedure,
    $a$where edition.season_id = p_season_id$a$,
    $a$where edition.season_id = p_season_id
     and not (race.slug = 'corsa-delle-regioni' and exists (
       select 1 from public.seasons giro_season
       where giro_season.id=edition.season_id and giro_season.game_year>=7
     ))$a$);

  -- When a federation project forces a full reflow, only actual racing
  -- days of the fixed Giro may occupy Italian / Elite slots. A stage on a
  -- protected day is still rejected by guard_long_season_race_stage.
  perform pg_temp.patch_giro_calendar('private.reflow_long_season_standard_editions(uuid)'::regprocedure,
    'select 1 from generate_series(candidate.start_day,candidate.start_day+v_finish) as occupied(day_number)',
    $a$select 1 from (
          select j from generate_series(candidate.start_day,candidate.start_day+v_finish) as days(j)
          where v_race.slug <> 'corsa-delle-regioni' or j = any(v_race.stage_days)
        ) as occupied(day_number)$a$);
  perform pg_temp.patch_giro_calendar('private.reflow_long_season_standard_editions(uuid)'::regprocedure,
    'for v_day in v_start..(v_start+v_finish) loop',
    $a$for v_day in v_start..(v_start+v_finish) loop
      continue when v_race.slug='corsa-delle-regioni' and v_day <> all(v_race.stage_days);$a$);
end;
$schedule$;
drop function pg_temp.patch_giro_calendar(regprocedure,text,text);

set constraints public.stages_day_slot_unique deferred;
do $move$
declare
  season_key uuid;
  moved integer;
begin
  select id into strict season_key from public.seasons
    where game_year=7 and status='planned' and ends_on=starts_on+34 for update;

  create temporary table giro_stage_moves on commit drop as
  select r.slug, r.country_id, e.id edition_id, t.id stage_id, t.stage_number, d.id previous_id,
    dest.id target_id, dest.day_number target_day, dest.calendar_date target_date,
    case when r.slug='mur-de-catalogne' or (r.slug='corsa-delle-regioni' and t.stage_number%2=0)
      then 'late' else 'early' end target_slot
  from (values ('corsa-delle-regioni',2,12),('mur-de-catalogne',9,1),('desert-to-sky-classic',10,1))
    as old(slug,first_day,stages)
  join public.races r on r.slug=old.slug and r.competition_type='standard'
  join public.race_editions e on e.race_id=r.id and e.season_id=season_key
  join public.race_categories c on c.id=e.race_category_id and c.code='elite'
  join public.stages t on t.race_edition_id=e.id and t.stage_number between 1 and old.stages
  join public.season_days d on d.id=t.season_day_id and d.season_id=season_key
    and d.day_number=old.first_day+(t.stage_number-1)/2
  join private.elite_calendar_plan_for_year(7) plan on plan.slug=r.slug and plan.stage_count=old.stages
  join public.season_days dest on dest.season_id=season_key
    and dest.day_number=private.elite_stage_calendar_day(7,r.slug,plan.start_day,t.stage_number)
    and dest.day_number<>all(private.long_season_protected_days())
  where t.day_slot::text=case when old.stages=1 or t.stage_number%2=0 then 'late' else 'early' end
    and t.departure_at=(d.calendar_date+case when t.day_slot='early' then time '14:00' else time '18:00' end) at time zone 'Europe/Paris';

  if (select count(*) from pg_temp.giro_stage_moves)<>14 then
    raise exception 'Unexpected original S7 dates, slots or stage counts.';
  end if;

  perform e.id from public.race_editions e where e.id in (select edition_id from pg_temp.giro_stage_moves)
    order by e.id for update;
  perform t.id from public.stages t where t.race_edition_id in (select edition_id from pg_temp.giro_stage_moves)
    order by t.id for update;

  if exists (
    select 1 from public.race_editions e join public.stages t on t.race_edition_id=e.id
    left join pg_temp.giro_stage_moves m on t.id=m.stage_id
    where e.id in (select edition_id from pg_temp.giro_stage_moves) and (
      m.stage_id is null or e.status not in ('planned','registration_open') or t.status <> 'planned'
      or exists(select 1 from public.race_registrations a where a.race_edition_id=e.id)
      or exists(select 1 from public.official_stage_simulations s where s.stage_id=t.id)
      or exists(select 1 from public.stage_results result where result.stage_id=t.id)
      or exists(select 1 from public.national_federation_race_projects p where p.activation_game_year=7
        and p.status in ('voting','scheduled','active') and p.country_id=m.country_id
        and m.target_day between p.start_day_number and p.start_day_number
          + (case p.start_day_slot when 'late' then 1 else 0 end + jsonb_array_length(p.stage_blueprint) - 1) / 2)
    )
  ) then raise exception 'A Season 7 race or destination is already committed.'; end if;

  -- Normal stage triggers maintain local times and registration deadlines.
  update public.stages t set season_day_id=m.target_id,
    day_slot=case when m.target_slot='early' then 'early' else 'late' end,
    departure_at=(m.target_date+case when m.target_slot='early' then time '14:00' else time '18:00' end) at time zone 'Europe/Paris'
  from pg_temp.giro_stage_moves m
  where t.id=m.stage_id and t.season_day_id=m.previous_id;
  get diagnostics moved=row_count;
  if moved<>14 then raise exception 'Expected 12 Giro stages and two classics.'; end if;
end;
$move$;

set constraints all immediate;

do $check$
begin
  if exists (
    select 1 from pg_temp.giro_stage_moves m
    join public.stages t on t.id=m.stage_id join public.race_editions e on e.id=m.edition_id
    where t.season_day_id<>m.target_id or t.day_slot::text<>m.target_slot
      or t.departure_at is distinct from ((m.target_date+case m.target_slot when 'early' then time '14:00' else time '18:00' end) at time zone 'Europe/Paris')
      or (m.stage_number=1 and (
        e.registration_closes_at is distinct from ((m.target_date+case m.target_slot when 'early' then time '08:00' else time '12:00' end) at time zone 'Europe/Paris')
        or e.withdrawal_closes_at is distinct from e.registration_closes_at
        or e.wildcard_closes_at is distinct from t.departure_at - interval '24 hours'
      ))
  ) or (select array_agg(target_day::integer order by stage_number) from pg_temp.giro_stage_moves where slug='corsa-delle-regioni')
      is distinct from array[4,4,5,5,6,6,7,7,9,9,10,10] then
    raise exception 'Stage dates or registration deadlines are inconsistent.';
  end if;

  if exists (
    select 1 from public.seasons s join public.race_editions e on e.season_id=s.id and e.status<>'cancelled'
    join public.races r on r.id=e.race_id join public.race_categories c on c.id=e.race_category_id
    join public.stages t on t.race_edition_id=e.id and t.status<>'cancelled'
    where s.game_year=7 and t.season_day_id in (select target_id from pg_temp.giro_stage_moves)
    group by t.season_day_id having count(distinct e.id) filter(where c.code='elite')>2
      or (bool_or(r.is_monument) and bool_or(r.is_grand_tour))
  ) then raise exception 'Elite or Monument collision on a new race day.'; end if;
end;
$check$;
commit;
