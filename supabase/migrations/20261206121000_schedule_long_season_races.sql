-- S7 and later: 35 days, championship-only blocks, and complete club tours.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';
set local application_name = 'long-season-race-calendar-s7';

create or replace function private.federation_event_day(p_game_year integer, p_competition text, p_template_day integer)
returns integer language sql immutable strict set search_path = '' as $$
  select case when p_game_year < 7 then p_template_day else
    case p_competition
      when 'continental_championship' then 20
      when 'continental_championship_junior' then 20
      when 'world_championship' then 34
      when 'world_championship_junior' then 34
      else p_template_day
    end end;
$$;

create or replace function private.long_season_protected_days()
returns smallint[] language sql immutable set search_path = '' as $$
  select array[1,8,18,20,24,34,35]::smallint[];
$$;

create or replace function private.long_season_elite_targets()
returns table(slug text, start_day integer) language sql immutable set search_path = '' as $$
  values ('corsa-delle-regioni',2), ('boucle-des-provinces',11), ('ruta-de-las-sierras',27),
    ('tour-des-volcans-du-pacifique',3), ('aurora-borealis-tour',9), ('tour-des-plaines',12),
    ('tour-des-hautes-vallees',21), ('cime-du-tyrol',2), ('couronne-des-ardennes',6),
    ('enfer-des-dunes',7), ('mur-de-catalogne',9), ('desert-to-sky-classic',10),
    ('classique-du-caucase',15), ('doyenne-des-collines',16), ('classique-des-hauts-cols',17),
    ('gp-de-la-pampa',17), ('paves-de-zelande',19), ('traversee-des-flandres',22),
    ('classique-des-lacs',23), ('chrono-des-fjords',25), ('patagonia-fin-del-mundo',26),
    ('classique-des-paves-de-bratislava',29), ('grand-prix-du-littoral',25);
$$;

create or replace function private.long_season_junior_open_start(p_slug text, p_template_day integer)
returns integer language sql immutable strict set search_path = '' as $$
  select case p_slug
    when 'prix-de-la-releve' then 11 when 'fleche-des-jeunes' then 12
    when 'tulpen-jeugdronde' then 13 when 'paves-du-nord-juniors' then 15
    when 'nordlys-junior-classic' then 16 when 'chrono-europeen-u19' then 17
    when 'col-des-espoirs' then 19 when 'sakura-rising-race' then 19
    when 'piccolo-giro-juniores' then 25 when 'vuelta-de-la-cantera' then 27
    when 'atlas-des-jeunes' then 29 when 'coupe-des-sprinteurs' then 30
    else p_template_day end;
$$;

create or replace function private.elite_calendar_plan_for_year(p_game_year integer)
returns table(slug text, start_day integer, first_slot text, stage_count integer,
  race_name text, short_name text, country_code text, race_format text,
  monument boolean, profiles jsonb)
language sql stable security definer set search_path = '' as $$
  select plan.slug,
    case when p_game_year >= 7 and target.start_day is not null then target.start_day
      when p_game_year >= 6 then case plan.slug
        when 'tour-des-plaines' then 9 when 'cime-du-tyrol' then 2
        when 'couronne-des-ardennes' then 6 when 'enfer-des-dunes' then 7
        else plan.start_day end
      else plan.start_day end,
    plan.first_slot, plan.stage_count, plan.race_name, plan.short_name,
    plan.country_code, plan.race_format, plan.monument, plan.profiles
  from private.s5_elite_calendar_plan() plan
  left join private.long_season_elite_targets() target on target.slug = plan.slug
  where p_game_year < 6 or plan.slug not in ('circuit-des-salines','gp-des-plaines-du-danube');
$$;

-- Keep the physical slot template shared across seasons. Consumers resolve the
-- day using the season of the list or edition so S6 drafts and history stay put.
create function pg_temp.patch_s7_race_function(p_signature regprocedure, p_from text, p_to text)
returns void language plpgsql set search_path = '' as $$
declare v_definition text;
begin
  v_definition := replace(pg_get_functiondef(p_signature),chr(13),'');
  if length(v_definition)-length(replace(v_definition,p_from,'')) <> length(p_from) then
    raise exception 'Unexpected S7 calendar anchor in %: %', p_signature, p_from;
  end if;
  execute replace(v_definition,p_from,p_to);
end;
$$;

do $legacy_calendar$
begin
  perform pg_temp.patch_s7_race_function('public.enforce_international_elite_stage_calendar()'::regprocedure,
    'select min(slot.day_number)::smallint',
    'select min(private.federation_event_day(v_game_year,slot.competition_code,slot.day_number))::smallint');
  perform pg_temp.patch_s7_race_function('public.enforce_international_elite_stage_calendar()'::regprocedure,
    'slot.day_number = v_day_number',
    'private.federation_event_day(v_game_year,slot.competition_code,slot.day_number) = v_day_number');
  perform pg_temp.patch_s7_race_function('public.guard_elite_edition_international_day()'::regprocedure,
    'slot.day_number = day.day_number',
    'private.federation_event_day(v_game_year,slot.competition_code,slot.day_number) = day.day_number');
  perform pg_temp.patch_s7_race_function('public.align_international_season_event_day()'::regprocedure,
    'select min(slot.day_number)::smallint',
    'select min(private.federation_event_day(v_game_year,slot.competition_code,slot.day_number))::smallint');
  perform pg_temp.patch_s7_race_function('public.align_development_international_calendar()'::regprocedure,
    'select min(slot.day_number)::smallint',
    'select min(private.federation_event_day(v_game_year,slot.competition_code,slot.day_number))::smallint');
  perform pg_temp.patch_s7_race_function('public.guard_international_selection_slot_day()'::regprocedure,
    E'   and day.day_number = new.day_number\n  join public.seasons as season\n    on season.id = edition.season_id',
    E'  join public.seasons as season\n    on season.id = edition.season_id\n   and day.day_number = private.federation_event_day(season.game_year,new.competition_code,new.day_number)');

  perform pg_temp.patch_s7_race_function('private.apply_s5_elite_calendar(uuid)'::regprocedure,
    'where season_id=p_season_id)<>28 then',
    'where season_id=p_season_id)<>private.game_season_day_count(v_year) then');
  perform pg_temp.patch_s7_race_function('private.apply_s5_elite_calendar(uuid)'::regprocedure,
    'where e.season_id=p_season_id and elite.season_id=p_season_id',
    'where v_year < 7 and e.season_id=p_season_id and elite.season_id=p_season_id');
  perform pg_temp.patch_s7_race_function('private.apply_s5_hybrid_calendar(uuid)'::regprocedure,
    'where season_id=p_season_id)<>28 then',
    'where season_id=p_season_id)<>private.game_season_day_count(v_year) then');
  perform pg_temp.patch_s7_race_function('private.apply_s5_hybrid_calendar(uuid)'::regprocedure,
    $from$(v_plan.category_code='elite' and v_start<>28)$from$,
    $to$(v_year < 7 and v_plan.category_code='elite' and v_start<>28)$to$);
  perform pg_temp.patch_s7_race_function('private.ensure_local_race_calendar_for_country(uuid,uuid)'::regprocedure,
    ') <> 28 then', ') <> private.game_season_day_count(v_season.game_year) then');
end;
$legacy_calendar$;

-- Registration/preparation already resolve their deadlines from the target
-- stage. Keep the two estimated schedules (host selection and auto call-ups)
-- on the same effective dates when the editions have not been seeded yet.
do $federation_schedule$
begin
  perform pg_temp.patch_s7_race_function('public.prepare_due_automatic_federation_professional_lineups(timestamptz)'::regprocedure,
    'order by slot.day_number, slot.slot_key',
    'order by private.federation_event_day(v_season.game_year,slot.competition_code,slot.day_number), slot.slot_key');
  perform pg_temp.patch_s7_race_function('public.ensure_continental_time_trial_championships_s2(uuid)'::regprocedure,
    'and day.day_number = 22;',
    'and day.day_number = private.federation_event_day(v_season.game_year,''continental_championship'',22);');
  perform pg_temp.patch_s7_race_function('public.ensure_world_time_trial_championship(uuid)'::regprocedure,
    'and day.day_number = 26;',
    'and day.day_number = private.federation_event_day(v_season.game_year,''world_championship'',26);');

  perform pg_temp.patch_s7_race_function('public.ensure_development_race_calendar_pre_federation_juniors(uuid)'::regprocedure,
    'select edition.id, stage.stage_number, stage.day_number, stage.name,',
    E'select edition.id, stage.stage_number,\n    case when v_game_year >= 7 then edition.start_day_number + stage.stage_number - 1\n      else stage.day_number end, stage.name,');

  perform pg_temp.patch_s7_race_function('public.compact_planned_stage_races(uuid)'::regprocedure,
    '<= 28',
    '<= (select private.game_season_day_count(season.game_year) from public.seasons season where season.id = p_season_id)');

  perform pg_temp.patch_s7_race_function('private.s6_protected_calendar_days(uuid)'::regprocedure,
    'select distinct slot.day_number::integer',
    'select distinct private.federation_event_day(season.game_year,slot.competition_code,slot.day_number)');
  perform pg_temp.patch_s7_race_function('private.s6_protected_calendar_days(uuid)'::regprocedure,
    E'  select 8 from public.seasons where id=p_season_id and game_year>=6\n  union',
    E'  select 8 from public.seasons where id=p_season_id and game_year=6\n  union\n  select unnest(private.long_season_protected_days())::integer\n  from public.seasons where id=p_season_id and game_year>=7\n  union');

  perform pg_temp.patch_s7_race_function('private.find_free_standard_race_start_day(uuid,uuid,integer,integer,uuid)'::regprocedure,
    E'  from generate_series(2, 29 - p_duration) as candidate(start_day)\n  where not exists (',
    E'  from public.seasons season\n  cross join lateral generate_series(2, private.game_season_day_count(season.game_year) + 1 - p_duration) as candidate(start_day)\n  where season.id = p_season_id\n    and (season.game_year < 7 or not exists (\n      select 1 from unnest(private.long_season_protected_days()) blocked(day_number)\n      where blocked.day_number between candidate.start_day and candidate.start_day + p_duration - 1\n    ))\n    and not exists (');
end;
$federation_schedule$;

create or replace function private.align_long_season_open_junior_edition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_start integer;
begin
  if new.competition_type <> 'open' or not exists (
    select 1 from public.seasons season where season.id=new.season_id and season.game_year >= 7
  ) then return new; end if;
  v_start := private.long_season_junior_open_start(new.slug, new.start_day_number);
  new.end_day_number := v_start + new.end_day_number - new.start_day_number;
  new.start_day_number := v_start;
  return new;
end;
$$;

create trigger align_long_season_open_junior_edition
before insert or update of season_id, slug, start_day_number, end_day_number, competition_type
on public.development_race_editions
for each row execute function private.align_long_season_open_junior_edition();

create or replace function private.assert_long_season_race_day(p_year integer, p_competition text, p_day integer)
returns void language plpgsql immutable set search_path = '' as $$
declare v_expected integer;
begin
  if p_year < 7 then return; end if;
  v_expected := case p_competition
    when 'national_road' then 8 when 'national_time_trial' then 8
    when 'continental_championship' then 20 when 'continental_road' then 20 when 'continental_time_trial' then 20
    when 'nations_cup' then 24
    when 'world_championship' then 34 when 'world_road' then 34 when 'world_time_trial' then 34
  end;
  if (v_expected is not null and p_day <> v_expected)
    or (v_expected is null and p_day = any(private.long_season_protected_days())) then
    raise exception 'La J% est incompatible avec le programme de la compétition % en saison %.',
      p_day, p_competition, p_year;
  end if;
end;
$$;

create or replace function private.guard_long_season_race_stage()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_race record;
begin
  select season.game_year,race.competition_type,day.day_number into v_race
  from public.stages stage
  join public.race_editions edition on edition.id=stage.race_edition_id and edition.status<>'cancelled'
  join public.races race on race.id=edition.race_id
  join public.seasons season on season.id=edition.season_id
    and season.game_year>=7 and season.status in ('planned','active')
  join public.season_days day on day.id=stage.season_day_id and day.season_id=season.id
  where stage.id=new.id and stage.status<>'cancelled';
  if found then
    perform private.assert_long_season_race_day(v_race.game_year,v_race.competition_type,v_race.day_number);
  end if;
  return null;
end;
$$;

create constraint trigger guard_long_season_race_stage
after insert or update of race_edition_id, season_day_id, status on public.stages
deferrable initially deferred for each row execute function private.guard_long_season_race_stage();

create or replace function private.guard_long_season_development_calendar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_edition record; v_day_number integer;
begin
  if tg_table_name = 'development_race_editions' then
    select e.start_day_number,e.end_day_number,e.competition_type,s.game_year into v_edition
    from public.development_race_editions e join public.seasons s on s.id=e.season_id
    where e.id=new.id and e.status<>'cancelled' and s.game_year>=7 and s.status in ('planned','active');
    if not found then return null; end if;
    for v_day_number in v_edition.start_day_number..v_edition.end_day_number loop
      perform private.assert_long_season_race_day(v_edition.game_year,v_edition.competition_type,v_day_number);
    end loop;
  else
    select e.start_day_number,e.end_day_number,e.competition_type,s.game_year,stage.day_number into v_edition
    from public.development_race_stages stage
    join public.development_race_editions e on e.id=stage.race_edition_id and e.status<>'cancelled'
    join public.seasons s on s.id=e.season_id
    where stage.id=new.id and s.game_year>=7 and s.status in ('planned','active');
    if not found then return null; end if;
    if v_edition.day_number not between v_edition.start_day_number and v_edition.end_day_number then
      raise exception 'Une étape junior sort des dates de son épreuve.';
    end if;
    perform private.assert_long_season_race_day(v_edition.game_year,v_edition.competition_type,v_edition.day_number);
  end if;
  return null;
end;
$$;

create constraint trigger guard_long_season_development_edition
after insert or update of season_id, competition_type, start_day_number, end_day_number, status on public.development_race_editions
deferrable initially deferred for each row execute function private.guard_long_season_development_calendar();

create constraint trigger guard_long_season_development_stage
after insert or update of race_edition_id, day_number on public.development_race_stages
deferrable initially deferred for each row execute function private.guard_long_season_development_calendar();

-- Repack one planned season. Track dates and load in memory instead of scanning
-- the race calendar for every candidate day. A move preserves an edition's
-- stages, their relative dates, start times and profile data.
create or replace function private.reflow_long_season_standard_editions(p_season_id uuid)
returns integer language plpgsql set search_path = '' as $$
declare
  v_season public.seasons%rowtype;
  v_race record;
  v_reserved record;
  v_start integer;
  v_finish integer;
  v_preference numeric;
  v_day integer;
  v_count integer := 0;
  v_shortened_limit integer;
  v_blocked constant smallint[] := private.long_season_protected_days();
  v_busy jsonb := '{}'::jsonb;
  v_moves jsonb := '[]'::jsonb;
  v_elite_count integer[] := array_fill(0,array[35]);
  v_upper_count integer[] := array_fill(0,array[35]);
  v_stage_count integer[] := array_fill(0,array[35]);
begin
  select * into v_season from public.seasons
  where id=p_season_id and game_year>=7 and status='planned' for update;
  if not found then return 0; end if;
  v_shortened_limit := private.game_season_day_count(v_season.game_year);
  if (select count(*) from public.season_days where season_id=p_season_id) <> v_shortened_limit then
    raise exception 'Le calendrier étendu exige toutes les journées de la saison %.', v_season.game_year;
  end if;

  if exists (
    select 1 from public.race_editions e join public.races r on r.id=e.race_id
    join public.stages t on t.race_edition_id=e.id
    where e.season_id=p_season_id and e.status<>'cancelled' and r.competition_type='standard'
      and (e.status not in ('planned','registration_open') or t.status not in ('planned','cancelled')
        or exists(select 1 from public.stage_results x where x.stage_id=t.id)
        or exists(select 1 from public.official_stage_simulations x where x.stage_id=t.id))
  ) then raise exception 'Une course déjà lancée ne peut pas être déplacée.'; end if;

  -- The source for later seasons can already follow the long plan. Do not
  -- repack a calendar that has the fixed Élite anchors and no blocking dates.
  if not exists (
    with club as materialized (
      select e.id,r.id as race_id,r.country_id,r.slug,c.code,d.day_number
      from public.race_editions e join public.races r on r.id=e.race_id
      join public.race_categories c on c.id=e.race_category_id
      join public.stages t on t.race_edition_id=e.id and t.status<>'cancelled'
      join public.season_days d on d.id=t.season_day_id
      where e.season_id=p_season_id and e.status<>'cancelled' and r.competition_type='standard' and r.status='active'
    )
    select 1 from club where day_number=any(v_blocked)
    union all
    select 1 from club join private.long_season_elite_targets() anchor on anchor.slug=club.slug
      where club.code='elite' group by club.id,anchor.start_day having min(club.day_number)<>anchor.start_day
    union all
    select 1 from club group by country_id,day_number having count(distinct id)>1
    union all
    select 1 from club where code='elite' group by day_number having count(distinct id)>2
  ) and not exists (
    select 1 from public.national_federation_race_projects where activation_game_year=v_season.game_year
      and status in ('voting','scheduled','active')
  ) then return 0; end if;

  -- Keep confirmed projects and open votes on their reserved dates. If one
  -- conflicts with a protected day, stop before altering any race or project.
  for v_reserved in
    select project.id, project.race_id, project.country_id, project.start_day_number,
      project.start_day_number + (case project.start_day_slot when 'late' then 1 else 0 end
        + jsonb_array_length(project.stage_blueprint) - 1) / 2 as end_day_number
    from public.national_federation_race_projects project
    where project.activation_game_year=v_season.game_year and project.status in ('voting','scheduled','active')
    order by project.start_day_number,project.id
  loop
    for v_day in v_reserved.start_day_number..v_reserved.end_day_number loop
      if v_day < 2 or v_day > v_shortened_limit or v_day = any(v_blocked)
        or v_busy ? (v_reserved.country_id::text||':'||v_day::text) then
        raise exception 'Le projet fédéral % réserve un créneau incompatible en J%.',v_reserved.id,v_day;
      end if;
      v_busy := v_busy || jsonb_build_object(v_reserved.country_id::text||':'||v_day::text,
        coalesce(v_reserved.race_id,v_reserved.id));
    end loop;
  end loop;

  for v_race in
    select e.id,e.race_id,r.country_id,r.slug,c.code,
      min(d.day_number)::integer first_day,max(d.day_number)::integer last_day,count(*)::integer stages,
      coalesce(anchor.start_day,project.start_day_number)::integer fixed_day,
      array_agg(d.day_number order by t.stage_number) stage_days
    from public.race_editions e join public.races r on r.id=e.race_id
    join public.race_categories c on c.id=e.race_category_id
    join public.stages t on t.race_edition_id=e.id and t.status<>'cancelled'
    join public.season_days d on d.id=t.season_day_id
    left join private.long_season_elite_targets() anchor on anchor.slug=r.slug and c.code='elite'
    left join public.national_federation_race_projects project on project.race_id=r.id
      and project.activation_game_year=v_season.game_year and project.status in ('scheduled','active')
    where e.season_id=p_season_id and e.status<>'cancelled' and r.competition_type='standard' and r.status='active'
    group by e.id,r.country_id,r.slug,c.code,anchor.start_day,project.start_day_number
    order by (coalesce(anchor.start_day,project.start_day_number) is null), count(*) desc,
      (c.code in ('elite','world','continental')) desc, min(d.day_number),r.slug,e.id
  loop
    v_finish := v_race.last_day-v_race.first_day;
    v_preference := 2 + (v_race.first_day - 2) * 33.0 / 26.0;
    select candidate.start_day into v_start
    from generate_series(coalesce(v_race.fixed_day,2),coalesce(v_race.fixed_day,v_shortened_limit-v_finish)) as candidate(start_day)
    where candidate.start_day between 2 and v_shortened_limit-v_finish
      and not exists (
        select 1 from generate_series(candidate.start_day,candidate.start_day+v_finish) as occupied(day_number)
        where occupied.day_number = any(v_blocked)
          or (v_busy ? (v_race.country_id::text||':'||occupied.day_number::text)
            and v_busy->>(v_race.country_id::text||':'||occupied.day_number::text) <> v_race.race_id::text)
          or (v_race.code='elite' and v_elite_count[occupied.day_number]>=2)
      )
    order by abs(candidate.start_day-v_preference)*3 + (
      select sum(v_stage_count[shift.day_number] + case when v_race.code in ('elite','world','continental')
        then 2*v_upper_count[shift.day_number] else 0 end)
      from generate_series(candidate.start_day,candidate.start_day+v_finish) shift(day_number)
    ),candidate.start_day limit 1;

    if v_start is null then raise exception 'Aucun créneau S7+ pour l’épreuve %. Les dates ne sont pas modifiées.', v_race.slug; end if;
    for v_day in v_start..(v_start+v_finish) loop
      v_busy := v_busy || jsonb_build_object(v_race.country_id::text||':'||v_day::text,v_race.race_id);
      if v_race.code='elite' then v_elite_count[v_day] := v_elite_count[v_day]+1; end if;
    end loop;
    foreach v_day in array v_race.stage_days loop
      v_day := v_day+v_start-v_race.first_day;
      v_stage_count[v_day] := v_stage_count[v_day]+1;
      if v_race.code in ('elite','world','continental') then v_upper_count[v_day] := v_upper_count[v_day]+1; end if;
    end loop;
    if v_start <> v_race.first_day then
      v_moves := v_moves || jsonb_build_array(jsonb_build_object('edition_id',v_race.id,'shift',v_start-v_race.first_day));
    end if;
  end loop;

  v_count := jsonb_array_length(v_moves);
  if v_count=0 then return 0; end if;
  set constraints public.stages_day_slot_unique deferred;
  -- Edition deadlines are adjusted independently from stage writes. For an
  -- Élite event the canonical stage trigger will recalculate them at the end.
  update public.race_editions edition set
    registration_closes_at = ((edition.registration_closes_at at time zone 'Europe/Paris')+make_interval(days=>move.shift)) at time zone 'Europe/Paris',
    withdrawal_closes_at = ((edition.withdrawal_closes_at at time zone 'Europe/Paris')+make_interval(days=>move.shift)) at time zone 'Europe/Paris',
    wildcard_closes_at = ((edition.wildcard_closes_at at time zone 'Europe/Paris')+make_interval(days=>move.shift)) at time zone 'Europe/Paris'
  from jsonb_to_recordset(v_moves) as move(edition_id uuid,shift integer)
  where edition.id=move.edition_id;

  update public.stages stage set season_day_id=target.id,
    departure_at=(target.calendar_date::timestamp + (stage.departure_at at time zone 'Europe/Paris')::time) at time zone 'Europe/Paris'
  from jsonb_to_recordset(v_moves) as move(edition_id uuid,shift integer),
    public.season_days old_day,public.season_days target
  where stage.race_edition_id=move.edition_id and stage.status<>'cancelled'
    and old_day.id=stage.season_day_id and target.season_id=p_season_id
    and target.day_number=old_day.day_number+move.shift;
  return v_count;
end;
$$;

-- Apply the approved schedule only after the season has all of its days.
-- The phased production delivery calls this for S7, not for the active S6.
create or replace function private.prepare_long_season_race_calendar(p_season_id uuid)
returns integer language plpgsql set search_path = '' as $$
declare v_year integer; v_count integer;
begin
  select game_year into v_year from public.seasons
  where id=p_season_id and game_year>=7 and status='planned' for update;
  if not found then return 0; end if;

  set constraints public.stages_day_slot_unique deferred;
  update public.stages stage set season_day_id=target.id,
    departure_at=(target.calendar_date::timestamp + (stage.departure_at at time zone 'Europe/Paris')::time) at time zone 'Europe/Paris'
  from public.race_editions edition join public.races race on race.id=edition.race_id,
    public.season_days target
  where stage.race_edition_id=edition.id and edition.season_id=p_season_id
    and edition.status in ('planned','registration_open') and stage.status='planned'
    and race.competition_type in ('continental_championship','world_championship')
    and target.season_id=p_season_id
    and target.day_number=private.federation_event_day(v_year,race.competition_type,0)
    and stage.season_day_id is distinct from target.id;

  update public.season_events event set season_day_id=target.id
  from public.season_days old_day, public.season_days target
  where event.season_day_id=old_day.id and old_day.season_id=p_season_id and target.season_id=p_season_id
    and ((event.event_type='continental_championships' and target.day_number=20)
      or (event.event_type='world_championships' and target.day_number=34))
    and event.season_day_id is distinct from target.id;

  v_count := private.reflow_long_season_standard_editions(p_season_id);
  return v_count;
end;
$$;

do $provision$
declare definition text;
begin
  perform pg_temp.patch_s7_race_function('private.reserve_s6_international_calendar_days(uuid)'::regprocedure,
    E'begin\n  -- Never rewrite a running season',
    E'begin\n  if exists(select 1 from public.seasons where id=p_season_id and game_year>=7) then\n    return private.prepare_long_season_race_calendar(p_season_id);\n  end if;\n  -- Never rewrite a running season');

  definition := replace(pg_get_functiondef('private.guard_s6_international_calendar_day()'::regprocedure),chr(13),'');
  if cardinality(string_to_array(definition,'season.game_year >= 6'))<>3 then
    raise exception 'Unexpected S6 protected stage guard.';
  end if;
  execute replace(definition,'season.game_year >= 6','season.game_year = 6');

  perform pg_temp.patch_s7_race_function('private.materialize_national_federation_race(uuid)'::regprocedure,
    'and v_gazette_day < 28 then',
    'and v_gazette_day < private.game_season_day_count(v_current_season.game_year) then');
end;
$provision$;

alter table public.national_federation_race_projects
  drop constraint national_federation_race_projects_day_valid,
  add constraint national_federation_race_projects_day_valid
    check (start_day_number between 1 and private.game_season_day_count(activation_game_year)) not valid,
  drop constraint national_federation_race_projects_gazette_day_valid,
  add constraint national_federation_race_projects_gazette_day_valid
    check (gazette_day_number is null or gazette_day_number between 1 and 35) not valid;

do $federation_projects$
declare validator constant regprocedure := 'private.validate_national_federation_race_blueprint(uuid,uuid,text,text,integer,text,jsonb)'::regprocedure;
  workshop constant regprocedure := 'public.get_national_federation_race_workshop_slots(uuid)'::regprocedure;
begin
  perform pg_temp.patch_s7_race_function(validator,
    E'  v_stage record;\n',
    E'  v_stage record;\n  v_game_year integer := (select game_year from public.seasons where id=p_target_season_id);\n  v_final_day integer := private.game_season_day_count(v_game_year);\n');
  perform pg_temp.patch_s7_race_function(validator, 'not between 2 and 28', 'not between 2 and v_final_day');
  perform pg_temp.patch_s7_race_function(validator, 'v_slot_index + v_stage_count - 1 > 55',
    'v_slot_index + v_stage_count - 1 >= 2*v_final_day');
  perform pg_temp.patch_s7_race_function(validator, 'La dernière étape dépasserait la J28.',
    'La dernière étape dépasserait la fin de saison.');
  perform pg_temp.patch_s7_race_function(validator,
    $from$    v_day_slot := case mod(v_slot_index, 2) when 0 then 'early' else 'late' end;$from$,
    $to$    v_day_slot := case mod(v_slot_index, 2) when 0 then 'early' else 'late' end;
    perform private.assert_long_season_race_day(v_game_year,'standard',v_day_number);$to$);
  -- Earlier seasons retain the original universal cap; S7 uses the existing
  -- country collision and one federal reservation per half-day, otherwise a
  -- global two-race cap makes the workshop unusable in the expanded calendar.
  perform pg_temp.patch_s7_race_function(validator,
    E'    if (\n      select count(*)\n      from public.stages as occupied_stage',
    E'    if v_game_year < 7 and (\n      select count(*)\n      from public.stages as occupied_stage');

  perform pg_temp.patch_s7_race_function(workshop,
    E'      or coalesce(occupied.race_count, 0) >= 2 or reservations.slot_index is not null\n  from days',
    E'      or (target.game_year < 7 and coalesce(occupied.race_count, 0) >= 2)\n      or (target.game_year >= 7 and days.day_number=any(private.long_season_protected_days()))\n      or reservations.slot_index is not null\n  from days cross join target');
  perform pg_temp.patch_s7_race_function(workshop, 'select days.day_number, days.calendar_date, protections.label, slot.code,',
    $to$select days.day_number, days.calendar_date,
    case when target.game_year>=7 then coalesce(protections.label,case days.day_number
      when 1 then 'Ouverture' when 8 then 'CN' when 18 then 'Pause' when 20 then 'CC'
      when 24 then case when target.game_year%4=0 then 'JQ' else 'NC' end
      when 34 then 'CM' when 35 then 'Clôture' end) else protections.label end, slot.code,$to$);

  perform pg_temp.patch_s7_race_function('private.enforce_federation_race_project_country_spacing()'::regprocedure,
    E'    v_day_number := floor(v_slot_index / 2.0)::integer + 1;',
    E'    v_day_number := floor(v_slot_index / 2.0)::integer + 1;\n    if v_day_number>private.game_season_day_count(new.activation_game_year) then\n      raise exception ''Une étape sort de la saison de destination.'';\n    end if;\n    perform private.assert_long_season_race_day(new.activation_game_year,''standard'',v_day_number);');
end;
$federation_projects$;

revoke all on function private.federation_event_day(integer,text,integer),
  private.long_season_protected_days(),private.long_season_elite_targets(),private.long_season_junior_open_start(text,integer),
  private.align_long_season_open_junior_edition(),private.assert_long_season_race_day(integer,text,integer),
  private.guard_long_season_race_stage(),private.guard_long_season_development_calendar(),
  private.reflow_long_season_standard_editions(uuid),private.prepare_long_season_race_calendar(uuid)
  from public,anon,authenticated;

drop function pg_temp.patch_s7_race_function(regprocedure,text,text);
notify pgrst,'reload schema';
commit;
