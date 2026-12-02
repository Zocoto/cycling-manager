-- Disposable PostgreSQL cluster only. Dependencies unrelated to capacity are
-- minimal stubs; gala tables and save/context/withdraw RPCs come from migrations.
create schema private;
create schema auth;
create role anon;
create role authenticated;
create role service_role;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create table public.seasons(id uuid primary key,game_year integer,status text);
create table public.teams(id uuid primary key,auth_user_id uuid,status text default 'active');
create table public.riders(id uuid primary key,team_id uuid,first_name text,last_name text);
create table public.rider_contracts(id uuid primary key default gen_random_uuid(),rider_id uuid,status text);
create table public.rider_season_ratings(rider_id uuid,season_id uuid,primary key(rider_id,season_id));
-- GALA_TABLES --
create function private.current_season_five_gala_team() returns uuid language sql stable as $$
  select id from public.teams where auth_user_id=auth.uid();
$$;
create function private.season_five_gala_can_access(uuid) returns boolean language sql stable as $$ select auth.uid() is not null; $$;
create function private.season_five_gala_team_identity(uuid) returns jsonb language sql stable as $$ select jsonb_build_object('id',$1,'name','Fixture team'); $$;
create function private.season_five_gala_roster(p_team uuid,p_entry uuid)
returns table(rider_id uuid,first_name text,last_name text,mountain numeric,hills numeric,flat numeric,time_trial numeric,cobbles numeric,sprint numeric,continental_eligible boolean)
language sql stable as $$
  -- Keep source-S5 eligibility after rollover.
  select id,first_name,last_name,70::numeric,70::numeric,70::numeric,70::numeric,70::numeric,70::numeric,true
  from public.riders where team_id=p_team;
$$;
insert into public.seasons values ('00000000-0000-4000-8000-000000000005',5,'active'),('00000000-0000-4000-8000-000000000006',6,'planned');
insert into public.season_gala_editions(id,source_season_id,target_game_year,status,visibility,registration_opens_at,registration_closes_at)
select id,id,game_year+1,'open','public',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day' from public.seasons;
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,150) n;
insert into public.teams(id,auth_user_id) select id,id from auth.users;
insert into public.riders(id,team_id,first_name,last_name)
select ('00000000-0000-4000-8000-'||lpad((n*100+i)::text,12,'0'))::uuid,
  ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Fixture','Rider '||i
from generate_series(100,102) n cross join generate_series(0,6) i;
insert into public.rider_contracts(rider_id,status) select id,'active' from public.riders;
insert into public.rider_season_ratings select id,'00000000-0000-4000-8000-000000000005' from public.riders;
insert into public.season_gala_events(edition_id,event_key,program,position,pcm_race_id,pcm_stage_id,stage_file,startlist_filename,native_capacity,native_min_riders,native_max_riders)
select '00000000-0000-4000-8000-000000000005',program||'-'||position,program,position::smallint,n,n,'fixture_'||n||'.cds','fixture_'||n||'.xml',22,7,8
from (select program,position,(row_number() over ())::integer n from (values('pro-tour'),('continental')) p(program) cross join generate_series(1,3) position) events;
