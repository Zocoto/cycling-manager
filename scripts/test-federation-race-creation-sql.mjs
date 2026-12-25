import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { testCreationTiers } from "./test-federation-race-creation-tiers-sql.mjs";

// In memory only. Use the actual workflow functions and the affected parts of
// the workshop and S7 migrations, without provisioning a remote test season.
const modulePath = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : "@electric-sql/pglite");
const db = new PGlite();
const sql = name => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replace(/\r\n/g, "\n");
const slice = (text, from, until) => {
  const start = text.indexOf(from);
  const end = text.indexOf(until, start);
  assert.ok(start >= 0 && end > start, from);
  return text.slice(start, end);
};
const definition = (migration, name) => slice(migration, name + "(", "\n$$;") + "\n$$;";
const workflow = sql("20260914100000_rebuild_federation_race_workflow");
const spacing = sql("20260925153000_space_same_country_standard_races");
const workshop = sql("20261110120020_finalize_federation_race_workshop");
const calendar = sql("20261206121000_schedule_long_season_races");
const id=n=>"'00000000-0000-0000-0000-"+("000000000000"+n).slice(-12)+"'";
const country=id(1),season=id(2),next=id(3),director=id(4),team=id(5),regional=id(6),elite=id(7),local=id(8);
const base=`
create schema if not exists private; create schema auth;create role anon;create role authenticated;create role service_role;
create table national_federation_infrastructures(country_id uuid, infrastructure_code text, level integer);
create table national_federation_infrastructure_specializations(country_id uuid,infrastructure_code text,active_specialization_code text);
create table seasons(id uuid,status text,game_year int,current_day_number int);
create table national_federation_renown(score integer);
create or replace function public.get_national_federation_course_renown(uuid) returns public.national_federation_renown language sql as $$select score from public.national_federation_renown limit 1$$;
create table race_categories(id uuid,code text,is_active bool default true,race_format_scope text default 'both');
create table races(id uuid,country_id uuid,competition_type text,status text,is_grand_tour boolean,name text);
create table race_editions(id uuid,race_id uuid,race_category_id uuid,season_id uuid,status text,display_name text);
create table stages(race_edition_id uuid,season_day_id uuid,day_slot text);
create table season_days(id uuid, season_id uuid,day_number int,calendar_date date);
create table development_race_editions(season_id uuid,start_day_number int,end_day_number int,competition_type text,status text);
create table national_federation_race_projects(id uuid default gen_random_uuid(), country_id uuid,submitted_season_id uuid,activation_game_year int,race_category_id uuid,submitted_by_director_id uuid,name text,short_name text,race_format text,category_code text,start_day_number int,start_day_slot text,stage_blueprint jsonb,score_snapshot jsonb,status text,creation_cost numeric,reputation_cost numeric,annual_maintenance_cost numeric,race_id uuid,rejected_at timestamp,updated_at timestamp, vote_round int default 0,vote_opened_at timestamptz, vote_closes_at timestamptz, reservation_account_id uuid, resources_reserved bool,reserved_reputation_cost numeric,decision_error text);
create table national_federation_accounts(id uuid,country_id uuid,season_id uuid,balance numeric,updated_at timestamp);
create table national_federation_terms(country_id uuid,start_game_year int,end_game_year int,president_director_id uuid,governance_mode text);
create table national_federation_race_votes(project_id uuid,team_id uuid,sporting_director_id uuid,choice text);
create table national_federation_race_electorate(project_id uuid,team_season_id uuid,team_id uuid,sporting_director_id uuid);
create table national_federation_transactions(account_id uuid,day_number integer,amount numeric,category text,description text,source_reference text,metadata jsonb);
create table national_federation_journal_entries(country_id uuid,season_id uuid,day_number integer,category text,title text,detail text,source_reference text);
create table team_seasons(id uuid,team_id uuid,season_id uuid,registration_country_id uuid,status text);
create table team_manager_assignments(team_id uuid,sporting_director_id uuid,role text,status text);
create table countries(id uuid,iso_alpha2 text);
create function auth.uid() returns uuid language sql as $$select ${director}::uuid$$;
create function public.get_current_federation_identity(text) returns table(country_id uuid,sporting_director_id uuid,team_id uuid) language sql as $$select ${country}::uuid,${director}::uuid,${team}::uuid$$;
create function public.ensure_transfer_next_season(uuid) returns uuid language sql as $$select ${next}::uuid$$;
create function private.game_season_day_count(int) returns int language sql as $$select 35$$;
create function private.long_season_protected_days() returns int[] language sql as $$select array[1,8,18,20,24,34,35]$$;
create function private.assert_long_season_race_day(int,text,int) returns void language plpgsql as $$begin if $3=any(private.long_season_protected_days()) then raise exception 'protected'; end if;end;$$;
create function private.get_national_federation_race_vote_deadline(uuid) returns timestamptz language sql as $$select now()+interval '1 day'$$;
create function public.initialize_due_national_federation_accounts() returns void language sql as $$select$$;
create function private.get_national_federation_reserved_hosting_amount(uuid,uuid) returns numeric language sql as $$select 20000$$;
create function private.create_team_operational_message(uuid,text,text,text,text,text,text,text,text,bool,timestamptz) returns void language sql as $$select$$;
insert into national_federation_accounts values(gen_random_uuid(),${country},${season},192000);
insert into national_federation_renown values(609);
insert into national_federation_terms values(${country},5,8,${director},'elected');
insert into team_seasons values(gen_random_uuid(),${team},${season},${country},'active');
insert into team_manager_assignments values(${team},${director},'general_manager','active');
insert into countries values(${country},'MA');
insert into seasons values(${season},'active',6,10),(${next},'planned',7,1);
insert into season_days select gen_random_uuid(),${next},i,current_date+i from generate_series(1,35) t(i);
insert into race_categories (id,code) values (${regional},'regional'),(${elite},'elite'),(${local},'local');
insert into races select ${id(10)},${country},'standard','active',false,'Route de l’Atlas';
insert into races values(${id(11)},${country},'standard','active',false,'Locale'),(${id(12)},${country},'national_road','active',false,'CN'),(${id(13)},${country},'standard','active',false,'Classic');
insert into race_editions select gen_random_uuid(),id,case when name='Locale' then ${local}::uuid else ${elite}::uuid end,${season},case when name='Classic' then 'cancelled' else 'active' end, name from races;
insert into race_editions values(gen_random_uuid(),${id(11)},${local},${next},'planned','Locale');
insert into stages select edition.id,day.id,'early' from race_editions edition cross join season_days day where edition.season_id=${next} and day.day_number=7;
`;
const one=async statement=>(await db.query(statement)).rows[0];
try{
  await db.exec(base);
  for (const f of [
    "private.validate_national_federation_race_blueprint",
    "public.save_national_federation_race_draft",
    "public.submit_national_federation_race_vote",
  ]) {
    await db.exec(definition(workflow, "create or replace function " + f));
  }
  await db.exec(definition(workshop, "create function public.get_national_federation_race_workshop_slots"));
  await db.exec(slice(spacing, "create or replace function private.enforce_federation_race_project_country_spacing(", "\ndo $$"));
  await db.exec(slice(workshop, "do $patch$", "  v_definition := pg_get_functiondef('public.vote_national_federation_race(")
    + "end;\n$patch$;");
  await db.exec(definition(calendar, "create function pg_temp.patch_s7_race_function"));
  await db.exec(slice(calendar, "do $federation_projects$", "\nrevoke all on function private.federation_event_day"));
  await db.exec(sql("20261225120500_federation_course_creation_capacity"));
  const terms=async()=>(await one(`select public.get_national_federation_race_creation_terms(${country},${season}) as terms`)).terms;
  const slots=(await db.query(`select * from public.get_national_federation_race_country_slots(${next},${country})`)).rows;
  assert.equal(slots.length,70);assert.equal(slots[13].country_conflict,'Locale');assert.equal(slots[14].unavailable,true);
  assert.equal((await terms()).capacity,0);
  await db.exec(`insert into national_federation_infrastructures values(${country},'race_organization_office',1)`);
  assert.deepEqual(await terms(),{existingRaceCount:1,renown:609,denseCalendar:false,officeLevel:1,capacity:2});
  const save=(day,category="regional")=>one(`select public.save_national_federation_race_draft('MA','Course test','TEST','one_day','${category}',${day},'early','[{"name":"Route","profileType":"flat","stageType":"road","segments":[{"distanceKm":120,"averageGradientPct":0,"terrainType":"flat","surfaceType":"asphalt"}]}]') as id`);
  await assert.rejects(save(7), /Une course du même pays/);
  await assert.rejects(save(8),/protected/);
  const project=(await save(10)).id;
  const budget=async()=>one('select creation_cost,annual_maintenance_cost,reputation_cost,status from national_federation_race_projects');
  assert.deepEqual(await budget(),{creation_cost:'146000',annual_maintenance_cost:'20000',reputation_cost:'0',status:'draft'});
  await db.exec("update national_federation_renown set score=900");
  assert.equal((await terms()).renown,609);
  await db.exec("update race_editions set status='active' where display_name='Classic'");
  await assert.rejects(save(10),/capacité/);
  const vote=()=>one(`select public.submit_national_federation_race_vote('MA','${project}')`);
  await assert.rejects(vote(),/capacité/);
  await db.exec(`update national_federation_infrastructures set level=3;insert into national_federation_infrastructure_specializations values(${country},'race_organization_office','dense_calendar');`);
  assert.equal((await terms()).capacity,5);
  await assert.rejects(vote(),/tarif/);
  await save(10);
  assert.equal((await budget()).creation_cost,'144000');
  await db.exec("update national_federation_accounts set balance=155000");
  await assert.rejects(vote(),/insuffisants/);
  await db.exec("update national_federation_accounts set balance=192000");
  await vote();
  assert.equal((await budget()).status,'voting');
  assert.equal((await one("select balance from national_federation_accounts")).balance,'48000');
  assert.equal((await one("select choice from national_federation_race_votes")).choice,'approve');
  await assert.rejects(vote(),/brouillon/);
  await assert.rejects(save(10),/engagé/);
  console.log("Federation race creation test passed on synthetic S6 and S7 calendars.");
  await testCreationTiers({ db, sql, terms, save, vote, budget, one });
} finally {
  await db.close();
}
