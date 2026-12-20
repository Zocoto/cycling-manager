begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- Sector tactics for new orders only. Past actions (including untargeted
-- responses), frozen start lists and incremental reads stay unchanged.
-- Called exclusively from the server with the verified session subject. Recheck
-- both identity and active management at every read and every order.
create or replace function public.cx_pilot_session(p_account uuid, p_request jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
set lock_timeout = '1s' set statement_timeout = '3s'
as $$
declare
  v_accounts constant uuid[] := array[
    '0c5bb531-5fc4-4bfa-85c9-02ece5487b44',
    'ee244935-5722-4626-a28f-dc3cf63aa6f4',
    '47b0f198-50d4-4f41-a02e-bd0a8bfec4ba',
    'c95a8ad8-3771-4c23-9141-5d1b9d749a00',
    '58140add-54c6-40af-9528-f823d0051d0f'
  ]::uuid[];
  v_team uuid;
  v_season public.seasons%rowtype;
  v_clock timestamptz;
  v_calendar jsonb;
  v_roster jsonb;
  v_registered jsonb;
  v_race text := p_request->>'raceId';
  v_start timestamptz;
  v_kind text := p_request->>'kind';
  v_orders jsonb := p_request->'orders';
  v_tick int;
  v_ack boolean := coalesce(v_kind='orders' and p_request->'compact'='true'::jsonb,false);
  v_frame boolean := coalesce(v_kind='frame',false);
  v_from_tick int := 0;
  v_now bigint;
  v_result jsonb;
begin
  if array_position(v_accounts,p_account) is null then
    raise exception 'CX_FORBIDDEN';
  end if;
  select a.team_id into v_team
    from public.sporting_directors d
    join public.team_manager_assignments a on a.sporting_director_id=d.id
    join public.teams t on t.id=a.team_id
    where d.auth_user_id=p_account and d.status='active' and t.status='active'
      and a.status='active' and a.role='general_manager'
    order by a.created_at desc, a.team_id limit 1;
  if v_team is null then raise exception 'CX_FORBIDDEN'; end if;
  select * into strict v_season from public.seasons where status='active';

  -- Never read personal roster details on the live fast paths.
  if not (v_ack or v_frame) then
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'name', concat_ws(' ',r.first_name,r.last_name),
      'teamId', v_team, 'teamName', coalesce(ts.display_name,t.internal_name),
      'color', (array['#a63827','#1c59af','#7a40aa','#9c6000','#08745a'])[array_position(v_accounts,p_account)],
      'cobbles', v.cobbles, 'downhill', v.downhill, 'prologue', v.prologue,
      'acceleration', v.acceleration, 'sprint', v.sprint, 'flat', v.flat,
      'hills', v.hills, 'mountain', v.mountain, 'endurance', v.endurance, 'resistance', v.resistance
    ) order by r.last_name,r.first_name,r.id) into v_roster
      from public.rider_contracts c
      join public.teams t on t.id=c.team_id
      join public.riders r on r.id=c.rider_id and r.status='active'
      join public.rider_season_ratings v on v.rider_id=r.id and v.season_id=v_season.id
      left join public.team_seasons ts on ts.team_id=t.id and ts.season_id=v_season.id
      where c.team_id=v_team and c.status='active';
  end if;

  -- Calendar uses Paris civil time (including changes of UTC offset). None of
  -- these days are international or rest days. Skip a conflicting road slot.
  with slots(day_no, local_hour, profile, label) as (
    values (case when v_season.game_year=6 then 16 else 5 end,20,'prairie','Cross du Moulin'),
           (case when v_season.game_year=6 then 19 else 12 end,16,'forest','Sous-bois des Fougères'),
           (case when v_season.game_year=6 then 22 else 26 end,20,'hills','Talus des Trois Chênes')
  ), schedule as (
    select *, (v_season.starts_on + (day_no - 1) + make_time(local_hour,0,0)) at time zone 'Europe/Paris' departure
    from slots
  )
  select jsonb_agg(jsonb_build_object('id', v_season.id::text || '-' || profile,
      'course',profile, 'name',label, 'start',floor(extract(epoch from departure)*1000)) order by departure)
    into v_calendar from schedule s
    where s.day_no <= v_season.ends_on - v_season.starts_on + 1
    -- Restrict both ownership checks and the freeze below to this one race.
    and (not (v_ack or v_frame) or v_race=(v_season.id::text || '-' || s.profile))
    and not exists (
      select 1 from public.season_days d join public.stages st on st.season_day_id=d.id
      where d.season_id=v_season.id and d.day_number=s.day_no and st.status<>'cancelled'
        and st.departure_at between s.departure - interval '30 minutes' and s.departure + interval '10 minutes'
    );

  -- One short, CX-only critical section. A read cannot resolve a tick while a
  -- command accepted before the deadline is still being committed.
  perform pg_advisory_xact_lock(981405011, v_season.game_year::integer);
  v_clock := clock_timestamp();
  v_now := floor(extract(epoch from v_clock)*1000);
  if p_request is not null then
    select to_timestamp((x->>'start')::double precision/1000) into v_start
      from jsonb_array_elements(v_calendar) x where x->>'id'=v_race;
    if v_start is null then raise exception 'CX_INVALID'; end if;
    if v_frame then
      if v_clock < v_start then raise exception 'CX_INVALID'; end if;
      if p_request ? 'fromTick' then
        if jsonb_typeof(p_request->'fromTick') is distinct from 'number'
          or (p_request->>'fromTick') !~ '^(0|[1-9][0-9]?)$'
        then raise exception 'CX_INVALID'; end if;
        v_from_tick := (p_request->>'fromTick')::int;
        if v_from_tick > least(96,floor(extract(epoch from v_clock - v_start)/5))
        then raise exception 'CX_INVALID'; end if;
      end if;
    end if;
  end if;

  -- Ratings are captured at registration. Revalidate ownership before racing,
  -- then freeze the field so a subsequent transfer cannot rewrite the result.
  if exists (select 1 from private.cx_pilot_entries e join jsonb_array_elements(v_calendar) x
             on e.race_id=x->>'id' where not e.locked) then
    delete from private.cx_pilot_entries e
      using jsonb_array_elements(v_calendar) x
      where not e.locked and e.race_id=x->>'id'
        and exists (
          select 1 from jsonb_array_elements(e.riders) r
          where not exists (
            select 1 from public.rider_contracts c
            where c.rider_id=(r->>'id')::uuid and c.team_id=e.team_id
              and (c.status='active' or (
                c.left_season_id=v_season.id and c.left_day_number >
                  ((to_timestamp((x->>'start')::double precision/1000) at time zone 'Europe/Paris')::date - v_season.starts_on + 1)
              ))
          )
        );
    update private.cx_pilot_entries e set locked=true
      from jsonb_array_elements(v_calendar) x
      where not e.locked and e.race_id=x->>'id' and (x->>'start')::bigint <= v_now;
  end if;
  if v_frame then
    -- No partial view of a mutable or empty start list.
    if not exists (select 1 from private.cx_pilot_entries where race_id=v_race and locked)
      or exists (select 1 from private.cx_pilot_entries where race_id=v_race and not locked)
    then raise exception 'CX_INVALID'; end if;
  elsif p_request is not null then
    if v_kind='register' then
      if v_clock>=v_start then raise exception 'CX_LATE'; end if;
      if jsonb_typeof(p_request->'riderIds') is distinct from 'array' then raise exception 'CX_INVALID'; end if;
      if p_request->'riderIds'='[]'::jsonb then
        delete from private.cx_pilot_entries where race_id=v_race and team_id=v_team;
      else
        if jsonb_array_length(p_request->'riderIds') not between 2 and 4 then raise exception 'CX_INVALID'; end if;
        select jsonb_agg(r order by ids.ord) into v_registered
          from jsonb_array_elements_text(p_request->'riderIds') with ordinality ids(id,ord)
          join jsonb_array_elements(v_roster) r on r->>'id'=ids.id;
        if jsonb_array_length(v_registered) is distinct from jsonb_array_length(p_request->'riderIds')
          or (select count(distinct r->>'id') from jsonb_array_elements(v_registered) r) <> jsonb_array_length(v_registered)
          or (select count(*) from private.cx_pilot_entries e where e.race_id=v_race and e.team_id<>v_team) >= 5
          or exists (select 1 from private.cx_pilot_entries e, jsonb_array_elements(e.riders) r
            where e.race_id=v_race and e.team_id<>v_team and (p_request->'riderIds') ? (r->>'id'))
        then raise exception 'CX_INVALID'; end if;
        insert into private.cx_pilot_entries(race_id, team_id, riders)
          values(v_race,v_team,v_registered)
          on conflict (race_id,team_id) do update set riders=excluded.riders;
      end if;
    elsif v_kind='orders' then
      v_tick := floor(extract(epoch from v_clock - v_start)/5);
      if v_tick not between 0 and 95 or (p_request->>'tick')::int is distinct from v_tick then
        raise exception 'CX_LATE';
      end if;
      select riders into v_registered from private.cx_pilot_entries where race_id=v_race and team_id=v_team;
      if v_registered is null or jsonb_typeof(v_orders) is distinct from 'object' then raise exception 'CX_INVALID'; end if;
      if (select count(*) from jsonb_object_keys(v_orders)) > 4 or exists (
        -- A prepared attack/counter may carry exactly one continuous order.
        -- Validate both with the same effort and target checks.
        select 1 from jsonb_each(v_orders) o
        cross join lateral (values (o.value,false), (o.value->'base',true)) cmd(value,is_base)
        where cmd.value is not null and (
          not exists (select 1 from jsonb_array_elements(v_registered) r where r->>'id'=o.key)
          or coalesce(cmd.value->>'action','') not in ('manage','place','pull','solo','attack','follow','protect','launch','respond','sprint')
          or (cmd.is_base and (
                o.value->>'action' not in ('attack','respond')
                or cmd.value->>'action' not in ('manage','pull','solo','follow','protect')
                or cmd.value ? 'base'))
          or case when jsonb_typeof(cmd.value->'effort')='number' then
                (cmd.value->>'effort')::numeric not between 0 and 100
                or mod((cmd.value->>'effort')::numeric,1) <> 0
              else true end
          or (cmd.value->>'action' in ('follow','protect','respond') and (
                jsonb_typeof(cmd.value->'targetId') is distinct from 'string' or cmd.value->>'targetId'=o.key))
          or (cmd.value->>'action'='protect' and not exists (
                select 1 from jsonb_array_elements(v_registered) r where r->>'id'=cmd.value->>'targetId'))
          -- The engine checks the actual group and the attack being countered.
          or (cmd.value->>'action' in ('follow','respond') and cmd.value->>'targetId' !~
                '^([a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}|bot-demo-([4-9]|1[0-9]))$')
        )
      ) then raise exception 'CX_INVALID'; end if;
      insert into private.cx_pilot_orders(race_id,team_id,tick,orders)
        values(v_race,v_team,v_tick,v_orders)
        on conflict (race_id,team_id,tick) do update set orders=excluded.orders;
      if v_ack then
        return jsonb_build_object('now',v_now,'teamId',v_team,'accepted',true);
      end if;
    else raise exception 'CX_INVALID';
    end if;
  end if;

  select jsonb_agg(x || jsonb_build_object(
    'entries',coalesce((select jsonb_agg(e.riders order by e.team_id) from private.cx_pilot_entries e
       where e.race_id=x->>'id'),'[]'::jsonb),
    'log',coalesce((select jsonb_agg(jsonb_build_array(o.tick,o.orders) order by o.tick,o.team_id)
       from private.cx_pilot_orders o where o.race_id=x->>'id' and o.tick>=v_from_tick
         and (o.team_id=v_team or (x->>'start')::bigint+(o.tick+1)*5000<=v_now)),
         '[]'::jsonb)
  ) order by (x->>'start')::bigint) into v_result from jsonb_array_elements(v_calendar) x;
  if v_frame then
    return jsonb_build_object('teamId',v_team,'now',v_now,'fromTick',v_from_tick,
      'roster','[]'::jsonb,'races',v_result);
  end if;
  return jsonb_build_object('teamId',v_team,'now',v_now,
    'roster',coalesce(v_roster,'[]'::jsonb),'races',coalesce(v_result,'[]'::jsonb));
end;
$$;
revoke all on function public.cx_pilot_session(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cx_pilot_session(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
