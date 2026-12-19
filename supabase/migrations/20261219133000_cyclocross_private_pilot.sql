begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- CX is an isolated event log. There are deliberately no route entries, triggers,
-- settlements, cron jobs, or foreign keys that could block a game operation.
create table private.cx_pilot_entries (
  race_id text not null,
  team_id uuid not null,
  riders jsonb not null check (jsonb_array_length(riders) = 2),
  locked boolean not null default false,
  primary key (race_id, team_id)
);
create table private.cx_pilot_orders (
  race_id text not null,
  team_id uuid not null,
  tick smallint not null check (tick between 0 and 95),
  orders jsonb not null check (jsonb_typeof(orders) = 'object'),
  primary key (race_id, team_id, tick),
  foreign key (race_id, team_id) references private.cx_pilot_entries on delete cascade
);
alter table private.cx_pilot_entries enable row level security;
alter table private.cx_pilot_orders enable row level security;
revoke all on private.cx_pilot_entries, private.cx_pilot_orders from public, anon, authenticated;

-- Called exclusively from the server with the verified session subject. Recheck
-- both identity and active management at every read and every order.
create function public.cx_pilot_session(p_account uuid, p_request jsonb default null)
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
    and not exists (
      select 1 from public.season_days d join public.stages st on st.season_day_id=d.id
      where d.season_id=v_season.id and d.day_number=s.day_no and st.status<>'cancelled'
        and st.departure_at between s.departure - interval '30 minutes' and s.departure + interval '10 minutes'
    );

  -- One short, CX-only critical section. A read cannot resolve a tick while a
  -- command accepted before the deadline is still being committed.
  perform pg_advisory_xact_lock(981405011, v_season.game_year::integer);
  v_clock := clock_timestamp();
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
      where not e.locked and e.race_id=x->>'id' and (x->>'start')::bigint <= floor(extract(epoch from v_clock)*1000);
  end if;
  if p_request is not null then
    select to_timestamp((x->>'start')::double precision/1000) into v_start
      from jsonb_array_elements(v_calendar) x where x->>'id'=v_race;
    if v_start is null then raise exception 'CX_INVALID'; end if;
    if v_kind='register' then
      if v_clock>=v_start then raise exception 'CX_LATE'; end if;
      if p_request->'riderIds'='[]'::jsonb then
        delete from private.cx_pilot_entries where race_id=v_race and team_id=v_team;
      else
        select jsonb_agg(r order by ids.ord) into v_registered
          from jsonb_array_elements_text(p_request->'riderIds') with ordinality ids(id,ord)
          join jsonb_array_elements(v_roster) r on r->>'id'=ids.id;
        if jsonb_array_length(p_request->'riderIds') is distinct from 2
          or jsonb_array_length(v_registered) is distinct from 2
          or v_registered->0->>'id'=v_registered->1->>'id'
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
      if v_registered is null or jsonb_typeof(v_orders) is distinct from 'object' or exists (
        select 1 from jsonb_each(v_orders) o
        where o.key not in (v_registered->0->>'id',v_registered->1->>'id')
           or coalesce(o.value->>'action','') not in ('manage','place','pull','attack','follow','protect','launch')
           or jsonb_typeof(o.value->'effort') is distinct from 'number'
           or (o.value->>'effort')::numeric not between 0 and 100
      ) then raise exception 'CX_INVALID'; end if;
      insert into private.cx_pilot_orders(race_id,team_id,tick,orders)
        values(v_race,v_team,v_tick,v_orders)
        on conflict (race_id,team_id,tick) do update set orders=excluded.orders;
    else raise exception 'CX_INVALID';
    end if;
  end if;

  select jsonb_agg(x || jsonb_build_object(
    'entries',coalesce((select jsonb_agg(e.riders order by e.team_id) from private.cx_pilot_entries e
       where e.race_id=x->>'id'),'[]'::jsonb),
    'log',coalesce((select jsonb_agg(jsonb_build_array(o.tick,o.orders) order by o.tick,o.team_id)
       from private.cx_pilot_orders o where o.race_id=x->>'id'
         and (o.team_id=v_team or (x->>'start')::bigint+(o.tick+1)*5000<=floor(extract(epoch from v_clock)*1000))),
         '[]'::jsonb)
  ) order by (x->>'start')::bigint) into v_result from jsonb_array_elements(v_calendar) x;
  return jsonb_build_object('teamId',v_team,'now',floor(extract(epoch from v_clock)*1000),
    'roster',coalesce(v_roster,'[]'::jsonb),'races',coalesce(v_result,'[]'::jsonb));
end;
$$;
revoke all on function public.cx_pilot_session(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cx_pilot_session(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
