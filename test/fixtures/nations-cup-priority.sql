-- Minimal schema for the two real workers. Scheduling, target resolution,
-- scoring, quotas and assignment writes are exercised by the test.
create role anon;
create role authenticated;
create role service_role;
create schema private;
create table seasons(id uuid primary key, status text, game_year integer, current_day_number integer);
create table countries(id uuid primary key, iso_alpha2 text, name text, continent_code text, is_active boolean);
create table riders(id uuid primary key, country_id uuid, first_name text, last_name text, status text);
create table rider_season_ratings(
  rider_id uuid, season_id uuid, mountain numeric, hills numeric, flat numeric, sprint numeric,
  cobbles numeric, endurance numeric, recovery numeric, resistance numeric, acceleration numeric,
  time_trial numeric, prologue numeric, primary key(rider_id, season_id)
);
create table rider_contracts(id uuid default gen_random_uuid(), rider_id uuid, team_id uuid, status text, created_at timestamptz);
create table team_manager_assignments(sporting_director_id uuid, team_id uuid, role text, status text);
create table rider_injuries(rider_id uuid, status text, started_at timestamptz, expected_recovery_at timestamptz);
create table races(id uuid primary key, competition_type text, slug text, championship_continent_code text);
create table race_editions(id uuid primary key, race_id uuid, season_id uuid, status text);
create table stages(race_edition_id uuid, departure_at timestamptz, stage_type text);
create table national_federation_nations_cup_assignments(season_id uuid, country_id uuid, division smallint, group_code text);
create table national_federation_nations_cup_heats(season_id uuid, division smallint, group_code text, slot_key text, race_edition_id uuid);
create table national_federation_olympic_events(season_id uuid, race_edition_id uuid, time_trial_race_edition_id uuid);
create table national_federation_olympic_qualifications(season_id uuid, country_id uuid, rider_quota int, time_trial_rider_quota int);
create table international_nation_qualification_snapshots(
  season_id uuid, country_id uuid, competition_code text, qualification_rank integer, is_qualified boolean
);
create table national_federation_selection_preferences(country_id uuid, season_id uuid, automatic_selection boolean);
create table national_federation_selection_slots(
  slot_key text primary key, profile_label text, label text, day_number int default 24, rider_limit int default 1,
  competition_code text default 'nations_cup', rider_category text default 'professional', active_from_game_year int default 3
);
create table national_federation_selection_lists(
  id uuid primary key default gen_random_uuid(), country_id uuid, season_id uuid, slot_key text, status text,
  revision int, created_by_director_id uuid, published_at timestamptz, updated_at timestamptz,
  unique(country_id,season_id,slot_key)
);
create table national_federation_selection_members(
  id uuid primary key default gen_random_uuid(), selection_list_id uuid, professional_rider_id uuid, owner_team_id uuid,
  owner_director_id uuid, response_status text, responded_at timestamptz, unique(selection_list_id,professional_rider_id)
);
create table sporting_director_messages(
  sporting_director_id uuid, season_id uuid, message_type text, sender_name text, subject text, preview text,
  body text, action_href text, action_label text, source_reference text, is_important boolean,
  unique(sporting_director_id,source_reference)
);
create table national_federation_journal_entries(
  country_id uuid, season_id uuid, day_number integer, category text, title text, detail text, source_reference text unique
);
-- The test starts with the races and the eligible pool already prepared.
create function reconcile_federation_callup_eligibility(timestamptz) returns void language plpgsql as $$begin end$$;
create function ensure_professional_nations_cup(uuid) returns void language plpgsql as $$begin end$$;
create function freeze_due_international_nation_qualifications(timestamptz) returns void language plpgsql as $$begin end$$;

insert into countries values(gen_random_uuid(),'MV','Maldives','AS',true);
insert into seasons values(gen_random_uuid(),'active',6,22);
insert into national_federation_selection_slots(slot_key,profile_label,label) values
  ('nc-cobbles','Pavés','Pavés'), ('nc-hills','Vallons','Vallons'), ('nc-mountain','Montagne','Montagne'),
  ('nc-sprint','Sprint','Sprint'), ('nc-time-trial','Chrono','CLM');
insert into races select gen_random_uuid(),competition_code,slot_key,null from national_federation_selection_slots;
insert into race_editions select gen_random_uuid(),r.id,s.id,'scheduled' from races r cross join seasons s;
insert into national_federation_nations_cup_assignments select s.id,c.id,4,'B' from seasons s cross join countries c;
insert into national_federation_nations_cup_heats
  select e.season_id,4,'B',r.slug,e.id from races r join race_editions e on e.race_id=r.id;
insert into stages
  select race_edition_id,'2026-12-27 18:00 Europe/Paris',
    case slot_key when 'nc-time-trial' then 'individual_time_trial' else 'road' end
  from national_federation_nations_cup_heats;

-- Five synthetic IDs with the ratings of the five initial Maldives selections.
insert into riders select gen_random_uuid(),c.id,'Test',label,'active' from countries c
  cross join (values('pav'),('hil'),('mtn'),('tt77'),('tt68')) t(label);
insert into rider_season_ratings
  select r.id,s.id,t.mo,t.val,t.pla,t.spr,t.pav,t.en,t.rec,t.res,t.acc,t.clm,t.pr
  from riders r cross join seasons s join (values
    ('pav', 65,55,67,46,68,62,67,70,54,52,59),
    ('hil', 74,81,55,69,51,62,72,72,75,64,66),
    ('mtn', 75,67,47,46,65,63,59,60,70,54,53),
    ('tt77',50,58,75,58,57,70,70,73,60,77,75),
    ('tt68',61,56,53,66,42,63,67,58,65,68,48)
  ) t(label,mo,val,pla,spr,pav,en,rec,res,acc,clm,pr) on true where r.last_name=t.label;
insert into team_manager_assignments values(gen_random_uuid(),gen_random_uuid(),'general_manager','active');
insert into rider_contracts(rider_id,team_id,status,created_at)
  select r.id,a.team_id,'active','2026-12-01' from riders r cross join team_manager_assignments a
  where r.last_name in ('tt77','tt68');
