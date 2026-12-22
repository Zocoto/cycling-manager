begin;
set local lock_timeout = '750ms';
set local statement_timeout = '5s';

-- Private pilot only. Generate a rolling window at read time, never create
-- road stages or trigger payments. The two next starts can be entered
-- independently, even across a change of civil date / UTC offset.
create function private.cx_pilot_calendar(
  p_season uuid, p_first date, p_last date, p_clock timestamptz, p_fast_id text
)
returns jsonb language sql stable set search_path = ''
as $calendar$
  with days as (
    select (p_clock at time zone 'Europe/Paris')::date as today
  ), slots as (
    select p_first + offset_day as day, hh,
      (p_first + offset_day + make_time(hh,0,0)) at time zone 'Europe/Paris' as departure
    from days
    cross join lateral generate_series(
      greatest(0,date '2026-12-22' - p_first,
        case when p_fast_id is not null then today - p_first else 0 end),
      least(p_last,today + 1) - p_first
    ) offset_day
    cross join (values (16),(20)) hours(hh)
  ), schedule as (
    -- The first forest round already has entrants. Preserve their snapshots
    -- and the earlier prairie result without reusing an ID on any other day.
    select p_season::text || '-forest' ||
      case when day = date '2026-12-22' and hh = 16 then ''
        else '-' || to_char(day,'YYYYMMDD') || '-' || hh end as id,
      'forest' as course, 'Sous-bois des Fougères' as label, departure
    from slots
    union all
    select p_season::text || '-prairie', 'prairie', 'Cross du Moulin',
      timestamp '2026-12-19 20:00' at time zone 'Europe/Paris'
    where date '2026-12-19' between p_first and p_last and p_fast_id is null
  ), windowed as (
    -- A compact request never scans the season or loads another field.
    select * from schedule s where p_fast_id = s.id
      and s.departure > p_clock - interval '10 minutes'
    union all
    (select * from schedule where p_fast_id is null and departure > p_clock
      order by departure limit 2)
    union all
    select * from schedule s where p_fast_id is null and s.departure <= p_clock
      and exists (select from private.cx_pilot_entries e where e.race_id=s.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',label,'course',course,
    'start',floor(extract(epoch from departure)*1000)) order by departure),'[]'::jsonb)
  from windowed;
$calendar$;
revoke all on function private.cx_pilot_calendar(uuid,date,date,timestamptz,text)
  from public,anon,authenticated,service_role;

-- Preserve the existing allowlist, roster checks, race lock, five-second
-- order deadlines, compact polling protocol and redaction of pending orders.
do $upgrade$
declare
  v_session constant regprocedure := 'public.cx_pilot_session(uuid,jsonb)'::regprocedure;
  v_def text;
  v_start int;
  v_end int;
  v_anchor text;
begin
  if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid=v_session)
    <> '3f9e9f57ccbcab1aac27bc139b1f0f2b' then
    raise exception 'Unexpected CX session definition.';
  end if;
  -- Do not silently drop a registration made since the rollout was checked.
  if exists (select from public.seasons s join private.cx_pilot_entries e
    on e.race_id=s.id::text||'-hills' where s.status='active' and s.game_year=6) then
    raise exception 'CX round already booked.';
  end if;
  v_def := replace(pg_get_functiondef(v_session),chr(13),'');
  v_start := position('  -- Calendar uses Paris civil time' in v_def);
  v_end := position('  if p_request is not null then' in v_def);
  if v_start = 0 or v_end <= v_start then raise exception 'Missing CX calendar.'; end if;
  v_def := overlay(v_def placing $replace$  -- Sample the clock only after acquiring the CX-only lock.
  perform pg_advisory_xact_lock(981405011, v_season.game_year::integer);
  v_clock := clock_timestamp();
  v_now := floor(extract(epoch from v_clock)*1000);
  v_calendar := private.cx_pilot_calendar(v_season.id,v_season.starts_on,v_season.ends_on,
    v_clock,case when v_frame or v_ack then v_race end);
$replace$ from v_start for v_end - v_start);
  v_def := replace(v_def,'  v_result jsonb;', '  v_result jsonb;
  v_last_finish bigint;');
  v_anchor := '  if v_frame then'||chr(10)||'    -- No partial view';
  if position(v_anchor in v_def) = 0 then raise exception 'Missing CX field freeze.'; end if;
  v_def := replace(v_def,v_anchor,$trim$  if not (v_frame or v_ack) then
    -- Revalidate first. An empty start or a race in progress cannot
    -- displace the most recent actual result (96 closed 5s intervals).
    select max((x->>'start')::bigint) into v_last_finish
    from jsonb_array_elements(v_calendar) x
    where (x->>'start')::bigint + 480000 <= v_now
      and exists (select from private.cx_pilot_entries e where e.race_id=x->>'id' and e.locked);

    -- Only retire superseded daily test logs. The FK cascades to their
    -- commands. Never delete the original pilot, a live field or a future entry.
    delete from private.cx_pilot_entries e using jsonb_array_elements(v_calendar) x
    where (x->>'start')::bigint < v_last_finish and e.race_id=x->>'id'
      and e.locked and e.race_id like v_season.id::text||'-forest-%';

    select coalesce(jsonb_agg(x order by (x->>'start')::bigint),'[]'::jsonb) into v_calendar
      from jsonb_array_elements(v_calendar) x
      where (x->>'start')::bigint > v_now
        or (x->>'start')::bigint = v_last_finish
        or ((x->>'start')::bigint + 480000 > v_now
          and exists (select from private.cx_pilot_entries e where e.race_id=x->>'id' and e.locked));
  end if;
$trim$||v_anchor);
  execute v_def;
end;
$upgrade$;
commit;
